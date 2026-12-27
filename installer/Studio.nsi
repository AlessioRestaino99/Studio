Unicode true
Name "Studio - Gestionale odontoiatrico"
OutFile "${OUTPUT}"
InstallDir "$LOCALAPPDATA\Programs\Studio"
InstallDirRegKey HKCU "Software\StudioOdontoiatrico" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
VIProductVersion "${VERSION}.0"
VIAddVersionKey /LANG=1040 "ProductName" "Studio"
VIAddVersionKey /LANG=1040 "ProductVersion" "${VERSION}"
VIAddVersionKey /LANG=1040 "FileVersion" "${VERSION}"
VIAddVersionKey /LANG=1040 "FileDescription" "Installer di Studio"
VIAddVersionKey /LANG=1040 "LegalCopyright" "Studio"

!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!define MUI_ICON "${STAGE}\Studio.ico"
!define MUI_UNICON "${STAGE}\Studio.ico"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN
!define MUI_FINISHPAGE_RUN_FUNCTION LaunchStudio
!define MUI_FINISHPAGE_RUN_TEXT "Apri Studio"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Italian"

Function .onInit
  ${IfNot} ${RunningX64}
  ${OrIfNot} ${AtLeastWin10}
    MessageBox MB_ICONSTOP "Studio richiede Windows 10 o 11 a 64 bit."
    Abort
  ${EndIf}
FunctionEnd

Function LaunchStudio
  Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\Avvia-Studio.ps1"'
FunctionEnd

Section "Studio"
  SetShellVarContext current
  IfFileExists "$INSTDIR\Avvia-Studio.ps1" 0 copy_files
    ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\Avvia-Studio.ps1" -Stop' $0
    IntCmp $0 0 copy_files
    MessageBox MB_ICONSTOP "Impossibile arrestare Studio. Chiudi il server e riprova."
    Abort
  copy_files:
  SetOutPath "$INSTDIR"
  File /r "${STAGE}\*.*"
  IfSilent silent_init interactive_init
  interactive_init:
  ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\Avvia-Studio.ps1" -Install' $0
  Goto check_init
  silent_init:
  nsExec::ExecToLog /TIMEOUT=15000 '"$INSTDIR\StudioServer.exe" "$INSTDIR\app\index.mjs" --initialize-default "$LOCALAPPDATA\Studio\Dati"'
  Pop $0
  check_init:
  StrCmp $0 "0" database_ready
    SetErrorLevel 1
    MessageBox MB_ICONSTOP "Impossibile inizializzare il database predefinito di Studio."
    Abort
  database_ready:
  WriteUninstaller "$INSTDIR\Disinstalla.exe"
  CreateDirectory "$SMPROGRAMS\Studio"
  CreateShortcut "$DESKTOP\Studio.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\Avvia-Studio.ps1"' "$INSTDIR\Studio.ico" 0
  CreateShortcut "$SMPROGRAMS\Studio\Studio.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\Avvia-Studio.ps1"' "$INSTDIR\Studio.ico" 0
  CreateShortcut "$SMPROGRAMS\Studio\Scegli database.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\Avvia-Studio.ps1" -Choose' "$INSTDIR\Studio.ico" 0
  CreateShortcut "$SMPROGRAMS\Studio\Arresta Studio.lnk" "$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" '-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\Avvia-Studio.ps1" -Stop' "$INSTDIR\Studio.ico" 0
  CreateShortcut "$SMPROGRAMS\Studio\Disinstalla Studio.lnk" "$INSTDIR\Disinstalla.exe"
  WriteRegStr HKCU "Software\StudioOdontoiatrico" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\StudioOdontoiatrico" "DisplayName" "Studio - Gestionale odontoiatrico"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\StudioOdontoiatrico" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\StudioOdontoiatrico" "UninstallString" '"$INSTDIR\Disinstalla.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\StudioOdontoiatrico" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\StudioOdontoiatrico" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  ExecWait '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "$INSTDIR\Avvia-Studio.ps1" -Stop' $0
  IntCmp $0 0 remove_files
  MessageBox MB_ICONSTOP "Impossibile arrestare Studio. Chiudi il server e riprova."
  Abort
  remove_files:
  Delete "$DESKTOP\Studio.lnk"
  Delete "$SMPROGRAMS\Studio\Studio.lnk"
  Delete "$SMPROGRAMS\Studio\Scegli database.lnk"
  Delete "$SMPROGRAMS\Studio\Arresta Studio.lnk"
  Delete "$SMPROGRAMS\Studio\Disinstalla Studio.lnk"
  RMDir "$SMPROGRAMS\Studio"
  Delete "$INSTDIR\Avvia-Studio.ps1"
  Delete "$INSTDIR\StudioServer.exe"
  Delete "$INSTDIR\Studio.ico"
  Delete "$INSTDIR\Disinstalla.exe"
  RMDir /r "$INSTDIR\app"
  RMDir /r "$INSTDIR\dist"
  RMDir /r "$INSTDIR\node_modules"
  RMDir /r "$INSTDIR\licenze"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "Software\StudioOdontoiatrico"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\StudioOdontoiatrico"
SectionEnd
