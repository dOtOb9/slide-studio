!define SLIDE_STUDIO_WAIT_MS_WHILE_UPDATED_APP_IS_STILL_EXITING 5000
!define SLIDE_STUDIO_CHECK_INTERVAL_MS 250
!define SLIDE_STUDIO_JAPANESE 1041
!define SLIDE_STUDIO_EXIT_CODE_CANCELLED_BY_USER 1
!define SLIDE_STUDIO_EXIT_CODE_REFUSED_WHILE_SILENT 2
!define SLIDE_STUDIO_RM_NOBODY_USES_FILE 0

!macro SLIDE_STUDIO_SET_R0_TO_OPEN_UNLESS_PROVEN_CLOSED
  StrCpy $R0 "open"
  ${IfNot} ${FileExists} "$INSTDIR\${MAINBINARYNAME}.exe"
    StrCpy $R0 "closed"
  ${Else}
    !insertmacro RestartManager_StartSession $R1
    ${If} $R1 != ""
      !insertmacro RestartManager_RegisterFile $R1 "$INSTDIR\${MAINBINARYNAME}.exe"
      ${If} $0 = 0
        System::Call 'RSTRTMGR::RmGetList(i R1, *i .r1, *i 0, p 0, *i .r3) i .r0'
        ${If} $0 == ${SLIDE_STUDIO_RM_NOBODY_USES_FILE}
          StrCpy $R0 "closed"
        ${EndIf}
      ${EndIf}
      !insertmacro RestartManager_EndSession $R1
    ${EndIf}
  ${EndIf}
!macroend

!macro SLIDE_STUDIO_WAIT_A_MOMENT_UNTIL_CLOSED
  System::Call 'kernel32::GetTickCount() i .R2'
  ${Do}
    !insertmacro SLIDE_STUDIO_SET_R0_TO_OPEN_UNLESS_PROVEN_CLOSED
    System::Call 'kernel32::GetTickCount() i .R4'
    IntOp $R4 $R4 - $R2
    ${If} $R0 == "closed"
    ${OrIf} $R4 >= ${SLIDE_STUDIO_WAIT_MS_WHILE_UPDATED_APP_IS_STILL_EXITING}
      ${ExitDo}
    ${EndIf}
    Sleep ${SLIDE_STUDIO_CHECK_INTERVAL_MS}
  ${Loop}
!macroend

!macro SLIDE_STUDIO_SET_R3_TO_QUESTION whatStopsInJapanese whatStopsInEnglish
  ${If} $LANGUAGE = ${SLIDE_STUDIO_JAPANESE}
    StrCpy $R3 "Slide Studio がまだ開いています。$\n$\n保存して、開いている Slide Studio をすべて閉じてから「再試行」を押してください。$\n$\n「キャンセル」を押すと、${whatStopsInJapanese}をやめます。開いている Slide Studio と、今入っている版はそのまま残ります。"
    ${If} $UpdateMode = 1
      StrCpy $R3 "$R3$\n更新のボタンを押した画面はもう閉じているので、使うときは開き直してください。次に開いたときに、また更新できます。"
    ${EndIf}
  ${Else}
    StrCpy $R3 "Slide Studio is still open.$\n$\nSave your work, close every Slide Studio window, then press Retry.$\n$\nCancel stops the ${whatStopsInEnglish}. Open windows and the installed version are left as they are."
    ${If} $UpdateMode = 1
      StrCpy $R3 "$R3$\nThe window you updated from has already closed. Open Slide Studio again to use it or to retry the update."
    ${EndIf}
  ${EndIf}
!macroend

!macro SLIDE_STUDIO_GO_ON_ONLY_AFTER_USER_CLOSED_EVERY_WINDOW whatStopsInJapanese whatStopsInEnglish
  ${Do}
    !insertmacro SLIDE_STUDIO_WAIT_A_MOMENT_UNTIL_CLOSED
    ${If} $R0 == "closed"
      ${ExitDo}
    ${EndIf}
    ${If} ${Silent}
      SetErrorLevel ${SLIDE_STUDIO_EXIT_CODE_REFUSED_WHILE_SILENT}
      Quit
    ${EndIf}
    !insertmacro SLIDE_STUDIO_SET_R3_TO_QUESTION "${whatStopsInJapanese}" "${whatStopsInEnglish}"
    ${If} ${Cmd} `MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION|MB_SETFOREGROUND "$R3" IDCANCEL`
      SetErrorLevel ${SLIDE_STUDIO_EXIT_CODE_CANCELLED_BY_USER}
      Quit
    ${EndIf}
  ${Loop}
!macroend

!macro NSIS_HOOK_PREINSTALL
  !insertmacro SLIDE_STUDIO_GO_ON_ONLY_AFTER_USER_CLOSED_EVERY_WINDOW "インストール" "installation"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro SLIDE_STUDIO_GO_ON_ONLY_AFTER_USER_CLOSED_EVERY_WINDOW "アンインストール" "uninstallation"
!macroend
