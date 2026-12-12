#!/usr/bin/env bash
# Runs the whole phone flow at many phone screen sizes (the space the browser leaves for the page) and fails if any screen scrolls.
cd "$(dirname "$0")/.."
fail=0
# small Android in Chrome, iPhone SE in Safari, iPhone mini in Safari, Galaxy S, iPhone 15, Pixel, iPhone Pro Max in Safari, iPhone Pro Max full screen
for s in 360x560 375x548 375x635 360x740 390x844 412x800 430x740 430x932; do
  if UI_SIZE=$s node test/ui.test.js > /tmp/ui-$s.log 2>&1; then echo "ok   $s"; else echo "FAIL $s"; grep -E "too tall|Error" /tmp/ui-$s.log | head -5; fail=1; fi
done
exit $fail
