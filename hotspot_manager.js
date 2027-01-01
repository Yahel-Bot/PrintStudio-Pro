const { exec } = require('child_process');

/**
 * Gestor de Zona con cobertura inalámbrica móvil (Windows Mobile Hotspot)
 * Utiliza WinRT (Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager)
 * para consultar el estado, SSID, contraseña y clientes conectados, así como
 * para encender o apagar la zona móvil sin requerir software adicional ni router Wi-Fi.
 */

let cachedHotspotInfo = null;
let lastHotspotQueryTime = 0;
const CACHE_TTL_MS = 3500;

function runPowerShellScript(script) {
    return new Promise((resolve) => {
        const encodedCommand = Buffer.from(script, 'utf16le').toString('base64');
        exec(`powershell.exe -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${encodedCommand}`, { 
            timeout: 25000,
            maxBuffer: 1024 * 1024 // 1MB buffer
        }, (error, stdout, stderr) => {
            if (error) {
                console.warn('PowerShell execution error:', error.message);
                return resolve({ success: false, error: error.message, stderr: stderr?.toString() });
            }
            try {
                const output = stdout.trim();
                if (!output) {
                    return resolve({ success: false, error: 'Empty output from PowerShell' });
                }
                const data = JSON.parse(output);
                return resolve({ success: true, ...data });
            } catch (e) {
                console.warn('Error parsing PowerShell JSON output:', e.message);
                console.warn('Raw output:', stdout);
                return resolve({ success: false, error: `JSON parse error: ${e.message}`, raw: stdout });
            }
        });
    });
}

async function getHotspotInfo(force = false) {
    const now = Date.now();
    if (!force && cachedHotspotInfo && (now - lastHotspotQueryTime < CACHE_TTL_MS)) {
        return cachedHotspotInfo;
    }
    const info = await executeGetHotspotInfo();
    if (info && info.success) {
        cachedHotspotInfo = info;
        lastHotspotQueryTime = Date.now();
    }
    return info;
}

function executeGetHotspotInfo() {
    const script = `
$ErrorActionPreference = 'Stop'
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $profiles = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetConnectionProfiles()
    
    if (-not $profiles -or $profiles.Count -eq 0) {
        Write-Output (@{ supported=$false; state='Off'; error='No network profiles found' } | ConvertTo-Json -Compress)
        return
    }
    
    # Priorizar adaptador WLAN físico para tethering
    $profile = $profiles | Where-Object { $_.IsWlanConnectionProfile -and $_.GetNetworkConnectivityLevel().ToString() -ne 'None' } | Select-Object -First 1
    if (-not $profile) {
        $profile = $profiles | Where-Object { $_.IsWlanConnectionProfile } | Select-Object -First 1
    }
    if (-not $profile) {
        $profile = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()
    }
    if (-not $profile) {
        $profile = $profiles[0]
    }
    
    $tm = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($profile)
    
    if (-not $tm) {
        Write-Output (@{ supported=$false; state='Off'; error='Tethering manager not available' } | ConvertTo-Json -Compress)
        return
    }
    
    $state = $tm.TetheringOperationalState.ToString()
    $cfg = $null
    $clients = 0
    
    try {
        $cfg = $tm.GetCurrentAccessPointConfiguration()
    } catch {}
    
    try {
        if ($state -eq 'On') {
            $clients = $tm.ClientCount
            try { [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::DisableNoConnectionsTimeout() } catch {}
        }
    } catch {}

    $hsIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -like '192.168.137.*' } | Select-Object -ExpandProperty IPAddress -First 1)
    if (-not $hsIp) { $hsIp = '192.168.137.1' }
    
    $result = @{
        supported = $true
        state = $state
        ssid = if ($cfg) { $cfg.Ssid } else { 'PrintStudio-Pro' }
        password = if ($cfg) { $cfg.Passphrase } else { 'printstudio123' }
        clients = $clients
        ip = $hsIp
        error = $null
    }
    
    Write-Output ($result | ConvertTo-Json -Compress)
} catch {
    Write-Output (@{ supported=$false; state='Off'; error=$_.Exception.Message } | ConvertTo-Json -Compress)
}
`;
    return runPowerShellScript(script);
}

async function setHotspotState(enable) {
    cachedHotspotInfo = null;
    const psEnable = enable ? '$true' : '$false';
    const script = `
$ErrorActionPreference = 'Stop'
$enable = ${psEnable}
try {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    $profiles = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetConnectionProfiles()
    
    if (-not $profiles -or $profiles.Count -eq 0) {
        Write-Output (@{ success=$false; supported=$false; state='Off'; error='No se encontraron perfiles de red en Windows.' } | ConvertTo-Json -Compress)
        return
    }
    
    $profile = [Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]::GetInternetConnectionProfile()
    if (-not $profile) {
        $profile = $profiles | Where-Object { $_.IsWlanConnectionProfile -and $_.GetNetworkConnectivityLevel().ToString() -ne 'None' } | Select-Object -First 1
    }
    if (-not $profile) {
        $profile = $profiles | Where-Object { $_.IsWlanConnectionProfile } | Select-Object -First 1
    }
    if (-not $profile) {
        $profile = $profiles[0]
    }
    
    $tm = [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]::CreateFromConnectionProfile($profile)
    
    if (-not $tm) {
        Write-Output (@{ success=$false; supported=$false; state='Off'; error='El administrador de zona móvil no está disponible.' } | ConvertTo-Json -Compress)
        return
    }
    
    $currentState = $tm.TetheringOperationalState.ToString()
    $opError = $null
    
    if ($enable) {
        if ($currentState -ne 'On') {
            try { [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::DisableNoConnectionsTimeout() } catch {}
            $asyncOp = $tm.StartTetheringAsync()
            $waitCount = 0
            while ($asyncOp.Status.ToString() -eq 'Started' -and $waitCount -lt 45) {
                Start-Sleep -Milliseconds 300
                $waitCount++
            }
            if ($asyncOp.Status.ToString() -eq 'Completed') {
                try {
                    $opRes = $asyncOp.GetResults()
                    if ($opRes -and $opRes.Status.ToString() -ne 'Success') {
                        $opError = "WinRT: $($opRes.Status) $($opRes.AdditionalErrorMessage)".Trim()
                    }
                } catch {}
            } elseif ($asyncOp.Status.ToString() -eq 'Error') {
                $opError = "Error WinRT al iniciar la zona móvil ($($asyncOp.ErrorCode))"
            }
        }
    } else {
        if ($currentState -ne 'Off') {
            $asyncOp = $tm.StopTetheringAsync()
            $waitCount = 0
            while ($asyncOp.Status.ToString() -eq 'Started' -and $waitCount -lt 45) {
                Start-Sleep -Milliseconds 300
                $waitCount++
            }
            if ($asyncOp.Status.ToString() -eq 'Completed') {
                try {
                    $opRes = $asyncOp.GetResults()
                    if ($opRes -and $opRes.Status.ToString() -ne 'Success') {
                        $opError = "WinRT: $($opRes.Status) $($opRes.AdditionalErrorMessage)".Trim()
                    }
                } catch {}
            }
        }
    }

    $waitSettle = 0
    while ($tm.TetheringOperationalState.ToString() -eq 'InTransition' -and $waitSettle -lt 20) {
        Start-Sleep -Milliseconds 250
        $waitSettle++
    }
    
    $finalState = $tm.TetheringOperationalState.ToString()
    $cfg = $null
    $clients = 0
    try {
        $cfg = $tm.GetCurrentAccessPointConfiguration()
    } catch {}
    try {
        if ($finalState -eq 'On') {
            $clients = $tm.ClientCount
            try { [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::DisableNoConnectionsTimeout() } catch {}
        }
    } catch {}

    $hsIp = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -like '192.168.137.*' } | Select-Object -ExpandProperty IPAddress -First 1)
    if (-not $hsIp) { $hsIp = '192.168.137.1' }

    $didMatchTarget = if ($enable) { $finalState -eq 'On' } else { $finalState -eq 'Off' }
    if (-not $didMatchTarget -and -not $opError) {
        $opError = if ($enable) { "Windows no pudo activar la zona móvil (estado actual: $finalState). Verifica que el Wi-Fi de la PC esté encendido." } else { "Windows no pudo desactivar la zona móvil (estado actual: $finalState)." }
    }
    
    $result = @{
        success = $didMatchTarget
        supported = $true
        state = $finalState
        ssid = if ($cfg) { $cfg.Ssid } else { 'PrintStudio-Pro' }
        password = if ($cfg) { $cfg.Passphrase } else { 'printstudio123' }
        clients = $clients
        ip = $hsIp
        error = $opError
        message = if ($finalState -eq 'On') { 'Zona Móvil iniciada con éxito' } else { 'Zona Móvil detenida' }
    }
    Write-Output ($result | ConvertTo-Json -Compress)
} catch {
    Write-Output (@{ success=$false; supported=$true; state='Off'; error=$_.Exception.Message } | ConvertTo-Json -Compress)
}
`;
    const res = await runPowerShellScript(script);
    if (res && res.supported !== false) {
        cachedHotspotInfo = res;
        lastHotspotQueryTime = Date.now();
    }
    return res;
}

module.exports = {
    getHotspotInfo,
    setHotspotState
};
