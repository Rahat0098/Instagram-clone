#!/usr/bin/env python3
"""E2E check of the shipped 'clone profile by username' flow against the local
dev server (serve.py). It opens the app, types a username into the terminal
modal, presses EXECUTE CLONE, waits for the success toast and reads back the
localStorage cache. /api/telegram is blocked by serve.py by default, so the
operator gets no alert.

Usage: python3 e2e-clone.py [username] [port]
"""
import json
import sys
import time

from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.support.ui import WebDriverWait

USERNAME = sys.argv[1] if len(sys.argv) > 1 else "leomessi"
PORT = sys.argv[2] if len(sys.argv) > 2 else "8012"
SHOT = "/data/user/0/ai.antigem/files/usr/tmp/opencode/e2e-clone.png"

opts = Options()
for a in ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage",
          "--window-size=430,932", "--hide-scrollbars"]:
    opts.add_argument(a)
drv = webdriver.Chrome(service=Service("/data/user/0/ai.antigem/files/usr/bin/chromedriver"),
                       options=opts)
try:
    drv.set_page_load_timeout(120)
    drv.get(f"http://127.0.0.1:{PORT}/?live=1")
    wait = WebDriverWait(drv, 60)
    # open the terminal modal from the wordmark button
    wait.until(EC.element_to_be_clickable((By.CSS_SELECTOR,
        'button[aria-label="Connect Instagram account"]'))).click()
    field = wait.until(EC.presence_of_element_located((By.CSS_SELECTOR,
        'input[placeholder="target_user"]')))
    field.clear()
    field.send_keys(USERNAME)
    drv.find_element(By.XPATH, "//button[contains(., 'EXECUTE CLONE')]").click()
    wait.until(EC.text_to_be_present_in_element((By.TAG_NAME, "body"), f"Cloned @{USERNAME}"))
    print(f"OK: toast 'Cloned @{USERNAME}' appeared")
    keys = drv.execute_script("return Object.keys(localStorage)")
    print("localStorage keys:", keys)
    found = drv.execute_script(
        "return Object.fromEntries(Object.entries(localStorage)"
        ".filter(([k]) => k.toLowerCase().includes('discover') || k.includes('profile')))")
    for k, v in found.items():
        print(f"  {k}: {str(v)[:180]}... contains {USERNAME}: {USERNAME in str(v)}")
    drv.save_screenshot(SHOT)
    print("screenshot:", SHOT)
finally:
    drv.quit()
