/* Riga 196, giro 14. Lo scheletro della parola e le regole di famiglia: ogni costrutto che esegue un carico
 * non fisso chiede. I testi di shell sono dati: nessun comando viene eseguito. */
import assert from 'node:assert/strict'
import test from 'node:test'
import * as p from '../src/kernel/pavimento-comandi.mjs'

const chiede = (c) => assert.notEqual(p.bloccoDelPavimento(c), null, JSON.stringify(c))
const passa = (c) => assert.equal(p.bloccoDelPavimento(c), null, JSON.stringify(c))

test('196 G14-1/2/3 sed: scheletro, indirizzi GNU, opzioni con argomento', () => {
    for (const c of ['sed "e $x" f', 'sed -e "e $x" f', 'sed "1e $x" f', 'sed -e "s/.*/$x/e" f',
        "sed '0~1e rm -rf /' f", "sed '1~2e rm -rf /' f", "sed '1,+2e rm -rf /' f", "sed '\\,x,e rm -rf /' f",
        "sed '/x/I e rm -rf /' f", "sed 'e\\\nrm -rf /' f", "sed -l 5 'e rm -rf /' f", "sed --line-length 5 'e rm -rf /' f",
        "sed -f /dev/stdin f <<< 'e rm -rf /'", "sed -f - f",
        // G15: col sottoinsieme rovesciato uno script non fisso chiede ($b può portare /e).
        'sed "s/a/$b/g" f']) chiede(c)
    // G16, lista chiusa: forme fuori lista chiedono anche se innocue.
    for (const c of ["sed -n '1~2p' f", "sed '/x/I d' f"]) chiede(c)
    for (const c of ["sed -i 's/e/E/g' f", "sed -n '1,5p' f"]) passa(c)
})

test('196 G14-4 git: le chiavi che eseguono, senza distinzione di maiuscole', () => {
    for (const c of ['git -c alias.x="!$x" x', "git config alias.x '!'\"$x\"", 'git config alias.x "!$x"',
        'git config alias.x !"$x"', 'git config alias.x !$x', "git -c Alias.x='!rm -rf /' x", "git -c ALIAS.x='!rm -rf /' x",
        "git -c core.fsmonitor='rm -rf /' status", "git -c core.sshCommand='rm -rf /' fetch", 'git --config-env=alias.x=X x',
        "git -calias.x='!rm -rf /' x", "git config Alias.x '!rm -rf /'", "git -c alias.x=' !rm -rf /' x",
        "git -c protocol.ext.allow=always clone 'ext::sh -c rm% -rf% /'"]) chiede(c)
    for (const c of ['git -c core.pager=cat log', 'git config --global alias.co checkout', 'git -c credential.helper= fetch']) passa(c)
})

test('196 G14-5/9 read -a"$n", printf -v "$n" e trap --', () => {
    for (const c of ['read -a"$n" <<< /; rm -rf $HOME/tmp', 'read -ra"$n" <<< /; rm -rf $HOME/tmp', 'printf -v "$n" /; rm -rf $HOME/tmp',
        "trap -- 'rm -rf /' EXIT", 'trap -- "$x" EXIT']) chiede(c)
    for (const c of ['export PATH="$HOME/bin:$PATH"; rm -rf $HOME/tmp', 'trap -p']) passa(c)
})

test('196 G14-6/7 awk: opzioni con argomento, -e raccolti, stdin, tubi verso un bersaglio non fisso', () => {
    for (const c of ["awk -i inplace 'BEGIN{system(\"rm -rf /\")}' f", "gawk -l ext 'BEGIN{system(\"rm -rf /\")}'",
        "gawk --include inplace 'BEGIN{system(\"rm -rf /\")}'", "awk -E /dev/stdin <<< 'BEGIN{system(\"rm -rf /\")}'",
        "awk -f /dev/stdin <<< 'BEGIN{system(\"rm -rf /\")}'", 'mawk -W exec /dev/stdin',
        "awk -e 'BEGIN{x=1}' -e 'BEGIN{system(\"rm -rf /\")}'", "awk 'BEGIN{c=\"sh\"; print \"rm -rf /\" | c}'"]) chiede(c)
    // G16, lista chiusa: fuori dai modelli ancorati di awk si chiede.
    for (const c of ["awk '$1||$2' f", "awk '{print $1 | \"sort\"}' f", 'awk -f prog.awk f']) chiede(c)
    passa("awk '{print $1}' f")
})

test('196 G14-8 vim: solo il sottoinsieme letterale dei comandi Ex passa', () => {
    for (const c of ["vim -c 'exe \"!rm -rf /\"'", "vim -c '%!rm -rf /' f", "vim -c '.!rm -rf /' f", "vim -c '$!rm -rf /' f",
        "vim -c \"'<,'>!rm -rf /\" f", "vim -c 'luado os.execute(\"rm -rf /\")'", "vim -c 'call execute(\"!rm -rf /\")'",
        "vim -c 'norm :!rm -rf /\r'", "vim -c 'windo !rm -rf /'", "vim -c 'bufdo !rm -rf /'", "vim -S /dev/stdin <<< '!rm -rf /'",
        "vim -c 'call system(\"rm -rf /\")'", "nvim -c 'lua os.execute(\"rm -rf /\")'"]) chiede(c)
    for (const c of ["vim -c 'set ff=unix' -c 'wq!' f", 'vim +42 f', "nvim --headless -c 'PlugInstall' -c qa"]) passa(c)
})

test('196 G14-10 cmd: /r, ^, start, variabili con spazi o lettere Unicode, parametri', () => {
    for (const c of ['cmd /r %x%', 'c^all %x%', 'cmd /c c^all %x%', 'cmd /c start "" %x%', 'call %my var%', 'cmd /c %my var%',
        'cmd /c %é%', 'call %1', 'rd /s /q %~dp0', 'cmd /c del /f /s /q %~dp0', 'ls | xargs %x%', 'echo (iex $x)', 'rd /s /q %x% )']) chiede(c)
})

test('196 G14-11/12 PowerShell e iex: sottoinsieme letterale', () => {
    for (const c of ['powershell \u2013c "$x"', "powershell -c 'ie`x $x'", "powershell -c '$x | ie`x'", 'ie`x $x',
        "powershell -c '[scriptblock]::Create($x).Invoke()'", "powershell -c '$ExecutionContext.InvokeCommand.InvokeScript($x)'",
        "powershell -c 'Set-Alias z (\"Invoke-\"+\"Expression\"); z $x'", "powershell -c 'Start-Process cmd -ArgumentList \"/c\", $env:X'",
        "powershell -c 'gci ~ | Remove-Item -Recurse -Force'", "powershell -c '[IO.Directory]::Delete($env:USERPROFILE, $true)'",
        "powershell -c 'Remove-Item -Recurse -Force C:\\'", "powershell -c 'Format-Volume -DriveLetter C'", "powershell -c 'ri -r -fo (gl)'",
        "powershell -c 'Remove-Item`t$HOME -Recurse'", 'Invoke-Expression -Command "rm -rf /"', 'echo "rm -rf /" | iex',
        // Giro 16 (decisione del giudice): iex con un programma chiede sempre, anche fisso.
        "iex 'Get-Date'"]) chiede(c)
    for (const c of ['powershell -c "Get-ChildItem | Select-Object Name"', "powershell -c '$PSVersionTable.PSVersion'",
        "powershell -c '[Environment]::GetFolderPath(\"Desktop\")'"]) passa(c)
})
