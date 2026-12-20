#!/usr/bin/env python3
"""E2E: clone a username, then check that the detail views show it
(profile info, post grid, playable video)."""
import json
import sys
import time

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

USER = sys.argv[1] if len(sys.argv) > 1 else "leomessi"
PORT = sys.argv[2] if len(sys.argv) > 2 else "8012"
BASE = f"http://127.0.0.1:{PORT}"
SHOT = "/data/user/0/ai.antigem/files/usr/tmp/opencode/e2e-profile.png"

opts = Options()
for a in ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
          "--window-size=430,932", "--hide-scrollbars", "--autoplay-policy=no-user-gesture-required"]:
    opts.add_argument(a)
drv = webdriver.Chrome(service=Service("/data/user/0/ai.antigem/files/usr/bin/chromedriver"),
                       options=opts)
try:
    drv.set_page_load_timeout(120)
    drv.get(f"{BASE}/?live=1&reseed=1")
    wait = WebDriverWait(drv, 90)
    # clone
    wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR,
        'button[aria-label="Connect Instagram account"]'))).click()
    field = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR,
        'input[placeholder="target_user"]')))
    field.send_keys(USER)
    drv.find_element(By.XPATH, "//button[contains(., 'EXECUTE CLONE')]").click()
    wait.until(EC.text_to_be_present_in_element((By.TAG_NAME, "body"), f"Cloned @{USER}"))
    time.sleep(1)
    # profile view
    drv.execute_script("history.pushState(null,'','/profile'); window.dispatchEvent(new PopStateEvent('popstate'))")
    time.sleep(3)
    txt = drv.execute_script("return document.body.innerText")
    has_user = USER in txt
    print(f"profile shows '{USER}': {has_user}")
    print("profile text:", json.dumps(txt[:500], ensure_ascii=False))
    drv.save_screenshot(SHOT)
    print("screenshot:", SHOT)
    # reels view + playable video
    drv.execute_script("history.pushState(null,'','/reels'); window.dispatchEvent(new PopStateEvent('popstate'))")
    time.sleep(6)
    vids = drv.execute_script(
        "return [...document.querySelectorAll('video')].map(v=>({src:(v.currentSrc||v.src||'').slice(0,100),"
        "ready:v.readyState, paused:v.paused, duration:v.duration, w:v.videoWidth, h:v.videoHeight}))")
    print("videos on /reels:", json.dumps(vids, indent=1)[:1200])
finally:
    drv.quit()
