# EV firmatore (Q16): the Windows helper behind the signer port of firme.mjs. It stays alive (-Azione servi): one JSON request
# per line on stdin, one JSON answer per line on stdout, the answer carries the request id. Requests: { id, azione, nome, ingresso }.
#   crea      nome : create (or open) an ES256 (ECDSA P-256) key in the TPM, Microsoft Platform Crypto Provider, ExportPolicy None;
#                    on create and on reopen ControllaCustodia refuses a key that is exportable or not in the TPM (no public key).
#   apri      nome : the same key, same provider and name, opened and never created: missing = 'chiave-assente'; same custody check.
#   firma     nome : ingresso = base64 bytes; valore = base64 IEEE-P1363 r||s (64 bytes), SHA-256. The server normalises S to low S.
#   esporta   nome : try to export the private key (it must fail: the key is not exportable); used by the tests only.
#   cancella  nome : delete the key from the TPM.
#   proteggi / svela : ingresso = base64; DPAPI CurrentUser (the software signer, only when the person chooses it).
# Errors carry the HRESULT of the innermost exception (`hresult`: '0x8009xxxx'): the server reads only the code, never the text,
# to tell a missing TPM (fallback) from a busy, locked or denied one (retry, then a visible error).
# The JSON keys are the Italian names of the server side (`ok`, `codice`, `valore`, `pubblica`, `hresult`): it reads nothing else.
param(
  [Parameter(Mandatory = $true)][ValidateSet('servi')][string]$Azione
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Core
Add-Type -AssemblyName System.Security

function Hresult($errore) {
  $e = $errore.Exception
  while ($null -ne $e.InnerException) { $e = $e.InnerException }
  return ('0x{0:X8}' -f $e.HResult)
}

# Round 6, C1: 'Impl Type' (NCRYPT_IMPL_TYPE_PROPERTY) describes the PROVIDER ("only applies to key storage providers",
# learn.microsoft.com/en-us/windows/win32/seccng/key-storage-property-identifiers), so it is read on the provider handle of the
# key (CngKey.ProviderHandle, NCryptGetProperty takes a provider or a key handle). Returns the DWORD, $null when it does not answer.
function ImplDelFornitore($k) {
  if (-not ('TalosNCrypt' -as [type])) {
    Add-Type -TypeDefinition 'using System; using System.Runtime.InteropServices; public static class TalosNCrypt { [DllImport("ncrypt.dll", CharSet = CharSet.Unicode)] public static extern int NCryptGetProperty(IntPtr h, string p, byte[] o, int c, out int r, int f); }'
  }
  $h = $k.ProviderHandle
  try { $b = New-Object byte[] 4; $n = 0; if ([TalosNCrypt]::NCryptGetProperty($h.DangerousGetHandle(), 'Impl Type', $b, 4, [ref]$n, 0) -ne 0 -or $n -ne 4) { return $null }; return [BitConverter]::ToUInt32($b, 0) } finally { $h.Dispose() }
}

# The key must stay in the TPM: ExportPolicy None, the Platform Crypto Provider, and 'Impl Type' with NCRYPT_IMPL_HARDWARE_FLAG
# (0x1), read on the provider and, if the provider is mute, on the key. Silent on both: 'impl-tipo-muto', a refusal that does not
# write the TPM-seen mark (round 6, C1). Returns $null or a refusal code.
function ControllaCustodia($k) {
  if ($k.ExportPolicy -ne [Security.Cryptography.CngExportPolicies]::None) { return 'chiave-esportabile' }
  $fornitore = $null
  try { $fornitore = [string]$k.Provider.Provider } catch { $fornitore = $null }
  if ($fornitore -cne 'Microsoft Platform Crypto Provider') { return 'chiave-non-nel-tpm' }
  $impl = $null
  try { $impl = ImplDelFornitore $k } catch { $impl = $null }
  if ($null -eq $impl) { try { $impl = [BitConverter]::ToUInt32($k.GetProperty('Impl Type', [Security.Cryptography.CngPropertyOptions]::None).GetValue(), 0) } catch { $impl = $null } }
  if ($null -eq $impl) { return 'impl-tipo-muto' }
  if (($impl -band 1) -eq 0) { return 'chiave-non-nel-tpm' }
  return $null
}

# The only place that touches CNG keys: opens the key in the Platform Crypto Provider, or with $crea creates it (ExportPolicy
# None). Returns @{ k; creata } or $null when the key is missing and $crea is false. Tests replace it with fake keys.
# Round 5, D0: CNG is reached only with TALOS_FIRMATORE_CNG=consentito, which only firmatore.mjs sets; under the test profile
# (TALOS_TEST_PROFILE=1, or NODE_TEST_CONTEXT set by node --test as in the CLI isTestProfile: round 6, C2) only with the explicit
# TALOS_FIRMATORE_TPM_VERO=1, even when the variable comes from outside.
function CngConsentito() {
  $prova = ($env:TALOS_TEST_PROFILE -eq '1') -or -not [string]::IsNullOrEmpty($env:NODE_TEST_CONTEXT)
  return ($env:TALOS_FIRMATORE_CNG -ceq 'consentito') -and (-not $prova -or $env:TALOS_FIRMATORE_TPM_VERO -eq '1')
}
function ApriChiave([string]$nome, [bool]$crea) {
  if (-not (CngConsentito)) { throw 'cng-non-consentito: TALOS_FIRMATORE_CNG is set only by firmatore.mjs (never under the test profile)' }
  $prov = New-Object Security.Cryptography.CngProvider('Microsoft Platform Crypto Provider')
  if ([Security.Cryptography.CngKey]::Exists($nome, $prov)) { return @{ k = [Security.Cryptography.CngKey]::Open($nome, $prov); creata = $false } }
  if (-not $crea) { return $null }
  $p = New-Object Security.Cryptography.CngKeyCreationParameters
  $p.Provider = $prov
  $p.ExportPolicy = [Security.Cryptography.CngExportPolicies]::None
  $p.KeyUsage = [Security.Cryptography.CngKeyUsages]::Signing
  return @{ k = [Security.Cryptography.CngKey]::Create([Security.Cryptography.CngAlgorithm]::ECDsaP256, $nome, $p); creata = $true }
}

function Fai([string]$azione, [string]$nome, [string]$ingresso) {
  try {
    if ($azione -eq 'proteggi' -or $azione -eq 'svela') {
      $dati = [Convert]::FromBase64String($ingresso)
      $sale = [Text.Encoding]::UTF8.GetBytes('TALOS-EV-FIRMATORE-SOFTWARE/1')
      $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
      if ($azione -eq 'proteggi') { $r = [Security.Cryptography.ProtectedData]::Protect($dati, $sale, $scope) }
      else { $r = [Security.Cryptography.ProtectedData]::Unprotect($dati, $sale, $scope) }
      return @{ ok = $true; valore = [Convert]::ToBase64String($r) }
    }
    if (@('crea', 'apri', 'firma', 'esporta', 'cancella') -cnotcontains $azione) { return @{ ok = $false; codice = 'azione-sconosciuta' } }
    if ($nome -cnotmatch '^TALOS-[A-Za-z0-9-]{1,80}\z') { return @{ ok = $false; codice = 'nome-non-valido' } }
    $apertura = ApriChiave $nome ($azione -eq 'crea')
    if ($null -eq $apertura) { return @{ ok = $false; codice = 'chiave-assente' } }
    $k = $apertura.k
    if ($azione -ceq 'apri') { $azione = 'crea' } # already opened without creating: from here the same custody check and answer
    if ($azione -eq 'crea') {
      try {
        # On create AND on reopen (review 3, R4).
        $rifiuto = ControllaCustodia $k
        $fp = '?'; try { $fp = [string]$k.Provider.Provider } catch { $fp = '?' }
        if ($null -ne $rifiuto) { return @{ ok = $false; codice = $rifiuto; dettaglio = ('ExportPolicy={0} provider={1}' -f $k.ExportPolicy, $fp) } }
        $blob = $k.Export([Security.Cryptography.CngKeyBlobFormat]::EccPublicBlob)
      } finally { $k.Dispose() }
      return @{ ok = $true; creata = $apertura.creata; pubblica = [Convert]::ToBase64String($blob) }
    }
    try {
      if ($azione -eq 'firma') {
        $dati = [Convert]::FromBase64String($ingresso)
        $e = New-Object Security.Cryptography.ECDsaCng($k)
        $s = $e.SignData($dati, [Security.Cryptography.HashAlgorithmName]::SHA256)
        return @{ ok = $true; valore = [Convert]::ToBase64String($s) }
      }
      if ($azione -eq 'esporta') {
        $esportata = $false; $errore = ''
        try { $null = $k.Export([Security.Cryptography.CngKeyBlobFormat]::Pkcs8PrivateBlob); $esportata = $true } catch { $errore = $_.Exception.Message }
        try { $null = $k.Export([Security.Cryptography.CngKeyBlobFormat]::EccPrivateBlob); $esportata = $true } catch { $errore = $_.Exception.Message }
        return @{ ok = $true; esportata = $esportata; politica = [string]$k.ExportPolicy; fornitore = $k.Provider.Provider; errore = $errore }
      }
      $k.Delete()
      return @{ ok = $true; cancellata = $true }
    } finally { $k.Dispose() }
  } catch {
    $codice = if ($_.Exception.Message -clike 'cng-non-consentito*') { 'cng-non-consentito' } else { 'cng' }
    return @{ ok = $false; codice = $codice; hresult = (Hresult $_); dettaglio = $_.Exception.Message }
  }
}

$utf8 = New-Object Text.UTF8Encoding($false)
$in = New-Object IO.StreamReader([Console]::OpenStandardInput(), $utf8)
$out = New-Object IO.StreamWriter([Console]::OpenStandardOutput(), $utf8)
$out.AutoFlush = $true
$out.NewLine = "`n"
while ($null -ne ($riga = $in.ReadLine())) {
  if ($riga.Trim() -eq '') { continue }
  $id = $null
  try {
    $q = $riga | ConvertFrom-Json
    $id = $q.id
    $r = Fai ([string]$q.azione) ([string]$q.nome) ([string]$q.ingresso)
  } catch {
    $r = @{ ok = $false; codice = 'richiesta-non-valida'; dettaglio = $_.Exception.Message }
  }
  $r['id'] = $id
  $out.WriteLine(($r | ConvertTo-Json -Compress))
}
