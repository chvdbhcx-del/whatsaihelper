#!/bin/sh
# Берёт общие скрипты страницы WhatsApp из Windows-версии (hivowa/src/*.js) и кладёт в public/_hv/a/shared/.
# Отличия для iPhone: страница живёт во фрейме оболочки, поэтому проверка `window.top !== window` убрана,
# а список шаблонов берётся у оболочки (window.parent.__hvHost.templates()).
# Запуск из корня репозитория: sh hivowa-ios/tools/sync-shared.sh [ветка, по умолчанию HEAD]
set -e
REF="${1:-HEAD}"
OUT="hivowa-ios/public/_hv/a/shared"
mkdir -p "$OUT"
for f in own templates labels personal; do
  {
    echo "// Скопировано из hivowa/src/$f.js ($REF, $(git rev-parse --short "$REF")) скриптом hivowa-ios/tools/sync-shared.sh. Не править здесь."
    git show "$REF:hivowa/src/$f.js" \
      | sed 's/if (window\.top !== window || /if (/' \
      | sed 's/__SORT__/(function () { try { return window.parent.__hvHost.sort(); } catch (e) { return { enabled: false, rules: [] }; } })()/' \
      | sed 's/__PERSONAL__/(function () { try { return !!window.parent.__hvHost.personal(window.__hvAccount); } catch (e) { return false; } })()/' \
      | sed 's/__META__/(function () { try { return window.parent.__hvHost.meta(); } catch (e) { return null; } })()/' \
      | sed 's/__TPL__/(function () { try { return window.parent.__hvHost.templates(); } catch (e) { return []; } })()/'
  } > "$OUT/$f.js"
  node --check "$OUT/$f.js"
done
echo "ok: $OUT"
