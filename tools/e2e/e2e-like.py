#!/usr/bin/env python3
"""E2E check of the double-tap like animation on the feed."""
import json
import sys
import time

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.action_chains import ActionChains
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

PORT = sys.argv[1] if len(sys.argv) > 1 else "8012"
SHOT = "/data/user/0/ai.antigem/files/usr/tmp/opencode/e2e-like.png"

opts = Options()
for a in ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
          "--window-size=430,932", "--hide-scrollbars"]:
    opts.add_argument(a)
drv = webdriver.Chrome(service=Service("/data/user/0/ai.antigem/files/usr/bin/chromedriver"),
                       options=opts)
try:
    drv.set_page_load_timeout(120)
    drv.get(f"http://127.0.0.1:{PORT}/?live=1")
    wait = WebDriverWait(drv, 90)
    media = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR, "div.relative.select-none")))
    time.sleep(1)
    ActionChains(drv).double_click(media).perform()
    time.sleep(0.25)
    state = drv.execute_script(
        "const o=document.querySelector('div.pointer-events-none svg.drop-shadow-2xl');"
        "const b=[...document.querySelectorAll('button')].find(x=>String(x.className).includes('ig-like-bounce'));"
        "const red=[...document.querySelectorAll('svg')].find(s=>String(s.getAttribute('class')).includes('fill-[hsl(var(--ig-like))]'));"
        "return {heartOverlay: !!o, bounceClass: !!b, redHeart: !!red};")
    print("animation state:", json.dumps(state))
    drv.save_screenshot(SHOT)
    print("screenshot:", SHOT)
finally:
    drv.quit()
