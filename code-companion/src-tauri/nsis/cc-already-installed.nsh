; Page shown only when Code Companion is already installed on this PC.
;
; Declared in installer.nsi as:
;   Page custom CcAlreadyInstalledPage CcAlreadyInstalledLeave
;
; It replaces the stock Tauri "Already Installed" choice page. Setup always
; installs over the current copy and keeps the user's data, so there is no
; "Uninstall before installing" option to pick.

Var CcInstallPageDialog
Var CcInstallPageLabel
Var CcInstallPageTitle
Var CcInstallPageSubtitle
Var CcInstallPageText

; WiX migration is not used by Code Companion (it only ships as an NSIS
; install), but installer.nsi calls FindWixInstall when downgrades are
; disabled. Keep the symbols available so that build option still compiles.
Var WixSearchResult

Function FindWixInstall
  StrCpy $WixSearchResult ""
FunctionEnd

Function CcAlreadyInstalledPage
  ; Passive mode (`/P`) and update mode (`/UPDATE`) install without this page.
  ${If} $PassiveMode = 1
  ${OrIf} $UpdateMode = 1
    Abort
  ${EndIf}

  ; Show this page only when a previous installation is registered.
  ReadRegStr $0 SHCTX "${UNINSTKEY}" ""
  ReadRegStr $1 SHCTX "${UNINSTKEY}" "UninstallString"
  ${If} "$0$1" == ""
    Abort
  ${EndIf}

  ; Compare this Setup version with the installed version:
  ; 0 = same version, 1 = installed copy is older (update), -1 = installed copy is newer.
  ; An empty or unreadable installed version counts as older (1).
  ReadRegStr $ExistingVersion SHCTX "${UNINSTKEY}" "DisplayVersion"
  nsis_tauri_utils::SemverCompare "${VERSION}" $ExistingVersion
  Pop $VersionCompareResult

  ${If} $VersionCompareResult = 0
    StrCpy $CcInstallPageTitle "Code Companion is already installed"
    StrCpy $CcInstallPageSubtitle "Version ${VERSION} is on this PC."
    StrCpy $CcInstallPageText "Code Companion ${VERSION} is already installed on this PC.$\r$\n$\r$\nClick Next to install it again and repair missing files. Your account, lessons, notes, games and settings stay on this PC."
  ${ElseIf} $VersionCompareResult = 1
    StrCpy $CcInstallPageTitle "Update Code Companion"
    StrCpy $CcInstallPageSubtitle "Version ${VERSION} is ready to install."
    StrCpy $CcInstallPageText "Code Companion ${VERSION} will replace the older version on this PC.$\r$\n$\r$\nClick Next to update now. Your account, lessons, notes, games and settings stay on this PC."
  ${Else}
    StrCpy $CcInstallPageTitle "A newer version is installed"
    StrCpy $CcInstallPageSubtitle "Version ${VERSION} is older than the copy on this PC."
    StrCpy $CcInstallPageText "A newer version of Code Companion is already installed on this PC.$\r$\n$\r$\nClick Cancel to close Setup and keep it. To install version ${VERSION} instead, uninstall Code Companion first, then run this Setup again."
  ${EndIf}

  !insertmacro MUI_HEADER_TEXT "$CcInstallPageTitle" "$CcInstallPageSubtitle"
  nsDialogs::Create 1018
  Pop $CcInstallPageDialog
  ${If} $CcInstallPageDialog == error
    Abort
  ${EndIf}
  ${NSD_CreateLabel} 0 0 100% 48u "$CcInstallPageText"
  Pop $CcInstallPageLabel

  ${If} $VersionCompareResult = -1
    ; No Next button: this Setup must not replace a newer version.
    GetDlgItem $0 $HWNDPARENT 1
    EnableWindow $0 0
  ${EndIf}

  nsDialogs::Show
FunctionEnd

Function CcAlreadyInstalledLeave
  ; Next always installs over the current copy. Nothing to uninstall.
FunctionEnd
