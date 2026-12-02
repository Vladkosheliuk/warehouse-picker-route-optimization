# API Integration Tutorial

## 1. Introduction

This tutorial demonstrates a complete warehouse
picking workflow using the REST API.

The example covers warehouse creation, map import,
inventory management, task assignment, route calculation
and picking confirmation.

The tutorial uses HTTP Basic authentication and
PowerShell.

Run the example against a development or test database,
not against production data.

## 2. Prerequisites

- Running Spring Boot backend.
- Configured PostgreSQL database.
- Existing manager account.
- Existing active picker account.
- PowerShell terminal.

See [Getting Started](GETTING_STARTED.md)
for application configuration.

## 3. Configure API Access

```powershell
$baseUrl = "http://localhost:8080"

function New-BasicHeaders($credentials) {
    $password = $credentials.GetNetworkCredential().Password

    $value = "$($credentials.UserName):$password"

    $bytes = [Text.Encoding]::UTF8.GetBytes($value)

    $encoded = [Convert]::ToBase64String($bytes)

    return @{
        Authorization = "Basic $encoded"
        "X-Requested-With" = "XMLHttpRequest"
    }
}

$manager = Get-Credential -Message "Manager credentials"

$managerHeaders = New-BasicHeaders $manager
```

Verify the account:

```powershell
Invoke-RestMethod `
    -Uri "$baseUrl/api/auth/me" `
    -Headers $managerHeaders
```

The returned role should be MANAGER.

## 4. Create a Warehouse

Use a unique identifier to avoid conflicts with
existing test records.

```powershell
$suffix = [Guid]::NewGuid().ToString("N").Substring(0, 8)

$body = @{
    name = "Integration Warehouse $suffix"
    description = "REST API integration example"
} | ConvertTo-Json

$warehouse = Invoke-RestMethod `
    -Uri "$baseUrl/api/warehouses" `
    -Method Post `
    -Headers $managerHeaders `
    -ContentType "application/json" `
    -Body $body

$warehouseId = $warehouse.id

$warehouse
```

Expected result: HTTP 201 and a warehouse identifier.

## 5. Import a Warehouse Map

Create a small connected warehouse layout.

```powershell
$map = @{
    nodes = @(
        @{
            code = "ENTRY"
            type = "ENTRANCE"
            x = 0
            y = 0
        },
        @{
            code = "S1"
            type = "STORAGE"
            x = 0
            y = 5
        },
        @{
            code = "S2"
            type = "STORAGE"
            x = 0
            y = 10
        },
        @{
            code = "EXIT"
            type = "EXIT"
            x = 0
            y = 15
        }
    )
    edges = @(
        @{
            from = "ENTRY"
            to = "S1"
            distanceM = 5
            bidirectional = $true
        },
        @{
            from = "S1"
            to = "S2"
            distanceM = 5
            bidirectional = $true
        },
        @{
            from = "S2"
            to = "EXIT"
            distanceM = 5
            bidirectional = $true
        }
    )
}

Invoke-RestMethod `
    -Uri "$baseUrl/api/warehouses/$warehouseId/map/import" `
    -Method Post `
    -Headers $managerHeaders `
    -ContentType "application/json" `
    -Body ($map | ConvertTo-Json -Depth 10)
```

Expected result: HTTP 201.

The warehouse now contains an entrance, two storage
locations and an exit.

## 6. Import Product Inventory

Add two products with different weights.

```powershell
$inventory = @{
    items = @(
        @{
            sku = "LAMP-$suffix"
            name = "Desk Lamp"
            weightKg = 1.2
            locationCode = "S1"
            quantity = 20
        },
        @{
            sku = "CHAIR-$suffix"
            name = "Office Chair"
            weightKg = 12.5
            locationCode = "S2"
            quantity = 20
        }
    )
}

Invoke-RestMethod `
    -Uri "$baseUrl/api/catalog/warehouses/$warehouseId/inventory/import" `
    -Method Post `
    -Headers $managerHeaders `
    -ContentType "application/json" `
    -Body ($inventory | ConvertTo-Json -Depth 10)
```

Retrieve available products:

```powershell
$products = Invoke-RestMethod `
    -Uri "$baseUrl/api/catalog/products?warehouseId=$warehouseId" `
    -Headers $managerHeaders

$products | Format-Table
```

## 7. Select a Picker

Retrieve existing user accounts.

```powershell
$users = Invoke-RestMethod `
    -Uri "$baseUrl/api/users" `
    -Headers $managerHeaders

$users |
    Where-Object {
        $_.role -eq "PICKER" -and $_.active
    } |
    Format-Table id, username, fullName
```

Select an active test picker whose credentials
are available.

```powershell
$pickerId = [long](Read-Host "Picker ID")
```

## 8. Create a Picking Task

```powershell
$taskItems = @(
    $products | ForEach-Object {
        @{
            productId = $_.id
            quantity = 1
        }
    }
)

$request = @{
    warehouseId = $warehouseId
    pickerId = $pickerId
    items = $taskItems
}

$task = Invoke-RestMethod `
    -Uri "$baseUrl/api/tasks" `
    -Method Post `
    -Headers $managerHeaders `
    -ContentType "application/json" `
    -Body ($request | ConvertTo-Json -Depth 10)

$taskId = $task.id

$task
```

Expected result:

- HTTP 201.
- Task status ASSIGNED.
- Recommended route prepared during assignment.

## 9. Calculate and Compare Routes

```powershell
$comparison = Invoke-RestMethod `
    -Uri "$baseUrl/api/routes/calculate/$taskId" `
    -Method Post `
    -Headers $managerHeaders

$comparison | ConvertTo-Json -Depth 20
```

The result contains the recommended route,
route metrics and the S-shape comparison
when available.

Equal results between the routing strategies
are valid for simple warehouse layouts.

This example is intended to demonstrate API
integration rather than algorithm superiority.

## 10. Authenticate as the Picker

```powershell
$picker = Get-Credential -Message "Assigned picker credentials"

$pickerHeaders = New-BasicHeaders $picker
```

Retrieve assigned tasks:

```powershell
Invoke-RestMethod `
    -Uri "$baseUrl/api/tasks/my" `
    -Headers $pickerHeaders
```

The newly assigned task should be included
in the response.

## 11. Start the Picking Task

```powershell
Invoke-RestMethod `
    -Uri "$baseUrl/api/tasks/$taskId/start" `
    -Method Post `
    -Headers $pickerHeaders
```

Expected task status: IN_PROGRESS.

## 12. Restore the Saved Route

```powershell
$state = Invoke-RestMethod `
    -Uri "$baseUrl/api/tasks/$taskId/route" `
    -Headers $pickerHeaders

$state | ConvertTo-Json -Depth 20
```

The response contains:

- Current picking task.
- Persistent route identifier.
- Current picking step.
- Selected route.
- Warehouse navigation graph.

The route should already exist because it was
prepared during task assignment.

## 13. Confirm Picking Stops

Use the saved route identifier and the current
picking step.

The route contains product collection stops
followed by the final exit.

```powershell
$routeId = $state.route.routeId

$step = $state.route.step

$stops = @($state.route.comparison.optimized.stops)

while ($step -lt ($stops.Count - 1)) {

    $stop = $stops[$step]

    Write-Host "Collect quantity:" $stop.quantity
    Write-Host "Product ID:" $stop.productId
    Write-Host "Storage node:" $stop.nodeId

    Read-Host "Press Enter to confirm collection"

    $confirmation = @{
        routeId = $routeId
        stopOrder = $step + 1
    } | ConvertTo-Json

    $result = Invoke-RestMethod `
        -Uri "$baseUrl/api/tasks/$taskId/route/confirm" `
        -Method Post `
        -Headers $pickerHeaders `
        -ContentType "application/json" `
        -Body $confirmation

    $step = $result.step
}
```

Each accepted confirmation updates the collected
quantity and advances the picking progress.

A repeated confirmation of an earlier stop is
rejected rather than counted again.

## 14. Complete the Task

After all products have been collected and the
picker has reached the exit:

```powershell
Invoke-RestMethod `
    -Uri "$baseUrl/api/tasks/$taskId/complete" `
    -Method Post `
    -Headers $pickerHeaders
```

Expected task status: COMPLETED.

## 15. Verify the Final Task State

Retrieve the task using the manager account:

```powershell
$completed = Invoke-RestMethod `
    -Uri "$baseUrl/api/tasks/$taskId" `
    -Headers $managerHeaders

$completed | ConvertTo-Json -Depth 10
```

Verify that:

- The task status is COMPLETED.
- Collected quantities equal required quantities.
- The completion timestamp is present.

## 16. Verify Access Restrictions

Attempt to access a manager-only endpoint using
the picker account:

```powershell
Invoke-RestMethod `
    -Uri "$baseUrl/api/users" `
    -Headers $pickerHeaders
```

Expected result: HTTP 403.

This demonstrates that backend authorization is
enforced independently of frontend navigation.

## 17. Test Data and Cleanup

The created warehouse, products, task and route
records are retained in the test database.

A warehouse with dependent records cannot be
removed through the normal deletion operation.

Use a disposable database for repeated integration
experiments. Do not remove related production data
to clean up a tutorial execution.

## 18. Related Documentation

- [API Reference](API_REFERENCE.md)
- [Getting Started](GETTING_STARTED.md)
- [OpenAPI Specification](openapi.yaml)
- [Database Schema](../database/DATABASE_SCHEMA.md)
- [Automated Testing](../testing/AUTOMATED_TESTING.md)