Unicode true
Name "Studio"
OutFile "${STAGE}\Studio.exe"
Icon "${STAGE}\Studio.ico"
RequestExecutionLevel user
SilentInstall silent
!include "FileFunc.nsh"

Section
  ${GetParameters} $0
  StrCmp $0 "-Choose" run
  StrCmp $0 "-Stop" run
  StrCmp $0 "-Install" run
  StrCpy $0 ""
  run:
  nsExec::Exec '"$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -STA -ExecutionPolicy Bypass -File "$EXEDIR\Avvia-Studio.ps1" $0'
  Pop $1
  StrCmp $1 "0" done
  SetErrorLevel 1
  done:
SectionEnd
