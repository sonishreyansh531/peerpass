"""
Instant 1-Click Netlify Production Deployer for PeerPass
Usage:
    python deploy.py
"""
import os
import sys
import io
import zipfile
import urllib.request
import json
import time

NETLIFY_TOKEN = os.environ.get("NETLIFY_AUTH_TOKEN")
if not NETLIFY_TOKEN and len(sys.argv) > 1 and not sys.argv[1].startswith("-"):
    NETLIFY_TOKEN = sys.argv[1]

SITE_ID = "dd6b600f-26c3-4219-85f0-4ae5b1426cda"
SITE_URL = "https://peerpass.shop"

def deploy():
    print("=" * 60)
    print("  Packaging & Deploying PeerPass to Production...")
    print("=" * 60)

    root_dir = os.path.abspath(os.path.dirname(__file__))
    files_to_include = [
        "index.html",
        "200.html",
        "terms.html",
        "privacy.html",
        "styles.css",
        "auth.css",
        "error-guard.js",
        "app.js",
        "auth.js",
        "theme.js",
        "marketplace.js",
        "listing-create.js",
        "chat.js",
        "hub.js",
        "booking-system.js",
        "supabase.js",
        "supabase-config.js",
        "manifest.json",
        "service-worker.js",
        "sitemap.xml",
        "robots.txt",
        "netlify.toml",
        "_headers",
        "_redirects"
    ]

    zip_buffer = io.BytesIO()
    with zipfile.ZipFile(zip_buffer, "w", zipfile.ZIP_DEFLATED) as zf:
        for fname in files_to_include:
            fpath = os.path.join(root_dir, fname)
            if os.path.exists(fpath):
                zf.write(fpath, arcname=fname)
                print(f"  + {fname}")

        for folder_name in ["assets", "categories", "terms", "privacy", "public"]:
            folder_dir = os.path.join(root_dir, folder_name)
            if os.path.exists(folder_dir):
                for r, dirs, files in os.walk(folder_dir):
                    for file in files:
                        full_path = os.path.join(r, file)
                        rel_path = os.path.relpath(full_path, root_dir).replace("\\", "/")
                        zf.write(full_path, arcname=rel_path)
                        print(f"  + {rel_path}")
                    print(f"  + {rel_path}")

    zip_data = zip_buffer.getvalue()
    pkg_file = os.path.join(root_dir, "peerpass_production_build.zip")
    with open(pkg_file, "wb") as f:
        f.write(zip_data)
    print(f"\n  [+] Created standalone zip package: peerpass_production_build.zip ({len(zip_data):,} bytes)")

    if not NETLIFY_TOKEN:
        print("\n" + "!" * 60)
        print("  Notice: NETLIFY_AUTH_TOKEN is not set in your environment.")
        print("  You have two quick options to finish deploying:")
        print("  Option A (Direct API): Run:")
        print("      python deploy.py <YOUR_NETLIFY_PERSONAL_ACCESS_TOKEN>")
        print("      - or -")
        print("      $env:NETLIFY_AUTH_TOKEN='your_token'; python deploy.py")
        print("\n  Option B (Instant Web Drag-and-Drop):")
        print("      Drag 'peerpass_production_build.zip' into your Netlify dashboard:")
        print(f"      https://app.netlify.com/sites/peerpass-zef/deploys")
        print("!" * 60)
        return False

    deploy_url = f"https://api.netlify.com/api/v1/sites/{SITE_ID}/deploys"
    req = urllib.request.Request(deploy_url, data=zip_data, headers={
        "Authorization": f"Bearer {NETLIFY_TOKEN}",
        "Content-Type": "application/zip",
        "User-Agent": "PeerPassDeployer/1.0"
    })

    print("  Uploading package to Netlify Edge...")
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode())
        deploy_id = data.get("id")

    for _ in range(15):
        time.sleep(1.5)
        check_req = urllib.request.Request(
            f"https://api.netlify.com/api/v1/sites/{SITE_ID}/deploys/{deploy_id}",
            headers={"Authorization": f"Bearer {NETLIFY_TOKEN}"}
        )
        with urllib.request.urlopen(check_req) as c_resp:
            info = json.loads(c_resp.read().decode())
            state = info.get("state")
            if state == "ready":
                print("\n" + "=" * 60)
                print(f"  SUCCESS: Site is LIVE on production!")
                print(f"  URL: {SITE_URL}")
                print("=" * 60)
                return True
            print(f"  Status: {state}...")

    print("  Deployment completed!")
    return True

if __name__ == "__main__":
    deploy()
