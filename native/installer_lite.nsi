!include "MUI2.nsh"

Name "CrimsonDB"
OutFile "..\releases\CrimsonDB_Setup_1.0.0.exe"
InstallDir "$LOCALAPPDATA\Programs\CrimsonDB"
InstallDirRegKey HKCU "Software\CrimsonDB" "Install_Dir"
RequestExecutionLevel user
SetCompressor /SOLID lzma

!define MUI_ICON "..\assets\crimsondb.ico"
!define MUI_UNICON "..\assets\crimsondb.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\CrimsonDB.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Abrir CrimsonDB ahora"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Spanish"
!insertmacro MUI_LANGUAGE "English"

Section "CrimsonDB" SecMain
  SectionIn RO
  SetOutPath "$INSTDIR"

  File "..\releases\CrimsonDB_Portable\CrimsonDB.exe"
  File "..\releases\CrimsonDB_Portable\crimsondb_server.exe"
  File "..\frontend\index.html"
  File "..\frontend\styles.css"
  File "..\frontend\app.js"
  File "..\assets\crimsondb.ico"

  CreateDirectory "$INSTDIR\bases_de_datos"

  WriteRegStr HKCU "Software\CrimsonDB" "Install_Dir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CrimsonDB" "DisplayName" "CrimsonDB"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CrimsonDB" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CrimsonDB" "DisplayIcon" "$INSTDIR\CrimsonDB.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CrimsonDB" "Publisher" "Neroplus"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CrimsonDB" "DisplayVersion" "1.0.0"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\CrimsonDB"
  CreateShortcut "$SMPROGRAMS\CrimsonDB\CrimsonDB.lnk" "$INSTDIR\CrimsonDB.exe" "" "$INSTDIR\crimsondb.ico" 0
  CreateShortcut "$SMPROGRAMS\CrimsonDB\Desinstalar CrimsonDB.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\CrimsonDB.lnk" "$INSTDIR\CrimsonDB.exe" "" "$INSTDIR\crimsondb.ico" 0
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\CrimsonDB.lnk"
  Delete "$SMPROGRAMS\CrimsonDB\CrimsonDB.lnk"
  Delete "$SMPROGRAMS\CrimsonDB\Desinstalar CrimsonDB.lnk"
  RMDir "$SMPROGRAMS\CrimsonDB"

  Delete "$INSTDIR\CrimsonDB.exe"
  Delete "$INSTDIR\crimsondb_server.exe"
  Delete "$INSTDIR\index.html"
  Delete "$INSTDIR\styles.css"
  Delete "$INSTDIR\app.js"
  Delete "$INSTDIR\crimsondb.ico"
  Delete "$INSTDIR\Uninstall.exe"

  DeleteRegKey HKCU "Software\CrimsonDB"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CrimsonDB"
  RMDir "$INSTDIR"
SectionEnd
