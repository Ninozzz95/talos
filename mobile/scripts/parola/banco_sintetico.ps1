<#
  Synthetic bench for the wake word (row 279): clips made by the Windows
  speech synthesiser, never anybody's recorded voice.

  positive/  sentences that contain "talos"
  negative/  sentences without it, including near words (Carlos, talco, ...)

  Every clip is 16 kHz, 16-bit, mono WAV. The list is fixed and the
  synthesiser is deterministic, so the same machine makes the same bench.

  Usage: pwsh -NoProfile -File banco_sintetico.ps1 -Uscita <empty folder>
#>
param([Parameter(Mandatory = $true)][string]$Uscita)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Speech

$positive = @(
    'Talos.', 'Talos!', 'Hey Talos.', 'Ehi Talos.', 'Ok Talos.', 'Ciao Talos.',
    'Talos, apri la chat.', 'Hey Talos, what time is it?', 'Ehi Talos, che tempo fa domani?',
    'Senti Talos, ricordami di chiamare Marco.'
)
$negative = @(
    'Carlos.', 'Hey Carlos.', 'Talco.', 'Tavolo.', 'Pathos.', 'Dallas.', 'Thalia.', 'Calos.', 'Atlas.',
    'Hey Siri.', 'Ok Google.', 'Alexa.', 'Hey Jarvis.',
    'Buongiorno, come stai oggi?', 'Domani piove, prendi l ombrello.', 'Il treno parte alle otto e mezza.',
    'Ho comprato il pane e il latte.', 'Mettiamo il tavolo in salotto.', 'Il talco è finito, compralo.',
    'Hai visto Carlos ieri sera?', 'La riunione è spostata a giovedì.', 'Accendi la luce della cucina.',
    'Good morning, how are you today?', 'The meeting starts at ten.', 'Please turn off the lights.',
    'I saw Carlos in Dallas last week.', 'Atlas is a big book of maps.', 'Thank you very much.',
    'Uno, due, tre, quattro, cinque.', 'Che cosa ci facciamo stasera?', 'Questa è una prova del microfono.'
)

if (Test-Path $Uscita) {
    if ((Get-ChildItem $Uscita -Force | Measure-Object).Count -gt 0) { throw "$Uscita non è vuota" }
} else { New-Item -ItemType Directory -Path $Uscita | Out-Null }
New-Item -ItemType Directory -Path (Join-Path $Uscita 'positive') | Out-Null
New-Item -ItemType Directory -Path (Join-Path $Uscita 'negative') | Out-Null

$sintesi = New-Object System.Speech.Synthesis.SpeechSynthesizer
$voci = $sintesi.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo } | Sort-Object Name
$formato = New-Object System.Speech.AudioFormat.SpeechAudioFormatInfo(16000, [System.Speech.AudioFormat.AudioBitsPerSample]::Sixteen, [System.Speech.AudioFormat.AudioChannel]::Mono)
$ritmi = @('slow', 'medium', 'fast')
$toni = @('low', 'medium', 'high')

function Get-Ssml($voce, $testo, $ritmo, $tono) {
    $t = [System.Security.SecurityElement]::Escape($testo)
    return "<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='$($voce.Culture.Name)'><voice name='$($voce.Name)'><prosody rate='$ritmo' pitch='$tono'>$t</prosody></voice></speak>"
}

$elenco = New-Object System.Collections.Generic.List[string]
foreach ($gruppo in @(@{ nome = 'positive'; frasi = $positive; toni = $toni }, @{ nome = 'negative'; frasi = $negative; toni = @('medium') })) {
    $i = 0
    foreach ($frase in $gruppo.frasi) {
        foreach ($voce in $voci) {
            foreach ($ritmo in $ritmi) {
                foreach ($tono in $gruppo.toni) {
                    $i++
                    $file = Join-Path (Join-Path $Uscita $gruppo.nome) ('{0}_{1:D4}.wav' -f $gruppo.nome, $i)
                    $sintesi.SetOutputToWaveFile($file, $formato)
                    $sintesi.SpeakSsml((Get-Ssml $voce $frase $ritmo $tono))
                    $sintesi.SetOutputToNull()
                    $elenco.Add(((Split-Path $file -Leaf), $voce.Name, $ritmo, $tono, $frase) -join "`t")
                }
            }
        }
    }
}
$sintesi.Dispose()
[System.IO.File]::WriteAllLines((Join-Path $Uscita 'elenco.tsv'), $elenco)
Write-Output ("voci: " + (($voci | ForEach-Object { $_.Name }) -join ', '))
Write-Output ("clip: " + $elenco.Count)
