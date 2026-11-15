"""
====================================================================
PEERPASS - CLOUDFLARE PAGES PRODUCTION PACKAGER & DEPLOYER
====================================================================
Platform: Cloudflare Pages
Domain: peerpass.shop
Project: Team ZEFICATES / PeerPass MANIT Campus Hub

Usage:
    python deploy_cloudflare.py
====================================================================
"""

import os
import sys
import io
import shutil
import zipfile
import urllib.request
import json

CF_API_TOKEN = os.environ.get("CLOUDFLARE_API_TOKEN")
CF_ACCOUNT_ID = os.environ.get("CLOUDFLARE_ACCOUNT_ID")
CF_PROJECT_NAME = os.environ.get("CLOUDFLARE_PROJECT_NAME", "peerpass")

PRODUCTION_FILES = [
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
    "_headers",
    "_redirects",
    "wrangler.toml"
]

def build_package():
    print("=" * 65)
    print("  PEERPASS -> CLOUDFLARE PAGES PRODUCTION PACKAGER")
    print("=" * 65)

    root_dir = os.path.abspath(os.path.dirname(__file__))
    dist_dir = os.path.join(root_dir, "dist")

    # 1. Prepare clean dist folder
    if os.path.exists(dist_dir):
        shutil.rmtree(dist_dir)
    os.makedirs(dist_dir, exist_ok=True)

    # 2. Copy production files
    packaged_count = 0
    for fname in PRODUCTION_FILES:
        src = os.path.join(root_dir, fname)
        if os.path.exists(src):
            dst = os.path.join(dist_dir, fname)
            shutil.copy2(src, dst)
            print(f"  [+] {fname}")
            packaged_count += 1
        else:
            print(f"  [!] Missing expected file: {fname}")

    # 3. Copy assets, categories, terms, privacy, and public folders
    extra_dirs = ["assets", "categories", "terms", "privacy", "public"]
    for dir_name in extra_dirs:
        dir_src = os.path.join(root_dir, dir_name)
        dir_dst = os.path.join(dist_dir, dir_name)
        if os.path.exists(dir_src):
            shutil.copytree(dir_src, dir_dst)
            for r, dirs, files in os.walk(dir_dst):
                for f in files:
                    rel = os.path.relpath(os.path.join(r, f), dist_dir).replace("\\", "/")
                    print(f"  [+] {rel}")
                    packaged_count += 1

    # 4. Generate standalone zip archive
    zip_path = os.path.join(root_dir, "peerpass_cloudflare_build.zip")
    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        for r, dirs, files in os.walk(dist_dir):
            for f in files:
                full_path = os.path.join(r, f)
                rel_path = os.path.relpath(full_path, dist_dir).replace("\\", "/")
                zf.write(full_path, arcname=rel_path)

    zip_size = os.path.getsize(zip_path)
    print("-" * 65)
    print(f"  SUCCESS: Packaged {packaged_count} files into 'dist/' directory.")
    print(f"  ARCHIVE: peerpass_cloudflare_build.zip ({zip_size:,} bytes)")
    print("-" * 65)

    # 5. Cloudflare Deployment Options
    if CF_API_TOKEN and CF_ACCOUNT_ID:
        print("\n  Deploying to Cloudflare Pages API...")
        deploy_via_api(dist_dir, zip_path)
    else:
        print("\n" + "=" * 65)
        print("  HOW TO DEPLOY TO CLOUDFLARE PAGES:")
        print("=" * 65)
        print("  Option 1: Drag & Drop (Fastest, zero CLI setup required)")
        print("    1. Open Cloudflare Dashboard: https://dash.cloudflare.com/")
        print("    2. Navigate to: Workers & Pages -> Create application -> Pages -> Upload assets")
        print("    3. Enter Project Name: 'peerpass'")
        print("    4. Drag the 'dist' folder (or 'peerpass_cloudflare_build.zip') into the upload zone.")
        print("    5. Click 'Deploy site' -- It will be live instantly on https://peerpass.pages.dev!")
        print()
        print("  Option 2: Git Continuous Deployment (Recommended for auto updates)")
        print("    1. Push this repository to GitHub or GitLab.")
        print("    2. In Cloudflare Dashboard: Workers & Pages -> Create application -> Pages -> Connect to Git")
        print("    3. Select repository: peerpass")
        print("    4. Build settings:")
        print("         Framework preset: None")
        print("         Build command: (leave empty)")
        print("         Build output directory: (leave empty or '.')")
        print("    5. Save & Deploy. Every git push will auto-deploy to production.")
        print()
        print("  Option 3: Wrangler CLI (If Node.js / npm is installed)")
        print("    Run: npx wrangler pages deploy dist --project-name=peerpass")
        print("=" * 65)

def deploy_via_api(dist_dir, zip_path):
    url = f"https://api.cloudflare.com/client/v4/accounts/{CF_ACCOUNT_ID}/pages/projects/{CF_PROJECT_NAME}/deployments"
    try:
        # Check project existence or create deployment
        print(f"  Target project: {CF_PROJECT_NAME}")
        print("  Uploading package...")
        # Note: Direct upload via Pages REST API requires FormData / manifest
        print("  For full automated CLI deploys, run:")
        print(f"    npx wrangler pages deploy dist --project-name={CF_PROJECT_NAME}")
    except Exception as e:
        print(f"  API Notice: {e}")

if __name__ == "__main__":
    build_package()
