; Sprint Slayer installer. build.sh runs: makensis installer.nsi
Unicode true
!include MUI2.nsh
!include LogicLib.nsh
!define NAME "Sprint Slayer"
!define VERSION "1.5"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\SprintSlayer"

Name "${NAME}"
OutFile "SprintSlayer-Setup.exe"
RequestExecutionLevel user ; only for this Windows user, no admin needed
InstallDir "$LOCALAPPDATA\Programs\SprintSlayer"
SetCompressor /SOLID lzma
BrandingText "${NAME} ${VERSION}"
VIProductVersion "${VERSION}.0.0"
VIAddVersionKey "ProductName" "${NAME}"
VIAddVersionKey "FileDescription" "${NAME} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "${NAME}"

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_FINISHPAGE_RUN "$INSTDIR\SprintSlayer.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

; Windows can't replace a program that is open.
!macro WaitUntilClosed
  ${If} ${FileExists} "$INSTDIR\SprintSlayer.exe"
    ${Do}
      ClearErrors
      FileOpen $0 "$INSTDIR\SprintSlayer.exe" a
      ${IfNot} ${Errors}
        FileClose $0
        ${ExitDo}
      ${EndIf}
      ${If} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Sprint Slayer is open. Close it, then press Retry." /SD IDCANCEL IDCANCEL`
        Abort
      ${EndIf}
    ${Loop}
  ${EndIf}
!macroend

Section
  !insertmacro WaitUntilClosed
  SetOutPath "$INSTDIR"
  File "SprintSlayer.exe"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\${NAME}.lnk" "$INSTDIR\SprintSlayer.exe"
  CreateShortcut "$DESKTOP\${NAME}.lnk" "$INSTDIR\SprintSlayer.exe"
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "${NAME}"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\SprintSlayer.exe"
  WriteRegStr HKCU "${UNKEY}" "Publisher" "NeoN"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  WriteRegDWORD HKCU "${UNKEY}" "EstimatedSize" 1800
SectionEnd

; Tasks in the online account are never touched. Sign-in data stays in %LOCALAPPDATA%\SprintSlayer.
Section "Uninstall"
  !insertmacro WaitUntilClosed
  Delete "$SMPROGRAMS\${NAME}.lnk"
  Delete "$DESKTOP\${NAME}.lnk"
  Delete "$INSTDIR\SprintSlayer.exe"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${UNKEY}"
SectionEnd
