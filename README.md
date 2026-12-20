# ☁️ R2 Cloud Vault

A lightweight, self-hosted **Cloudflare R2** file uploader and **Google Drive–style Admin Dashboard** built with Node.js, Express, and Vanilla JS.

Upload videos, images, PDFs, ZIP archives, and other files directly from the browser to Cloudflare R2 using **Presigned URLs** with real-time animated progress bars—plus a password-protected Admin Dashboard with live image/video thumbnails, in-browser preview, and direct downloads.

---

## ✨ Features

### Public Uploader Frontend

- **Dark & Light Mode** with persistent theme preference.
- **Direct-to-R2 Uploads** via S3 Presigned PUT URLs (no server bandwidth bottleneck).
- **Multiple File Upload** with drag-and-drop support.
- **Animated Upload Button & Real-Time Progress Bars** for every file.
- **Automatic R2 Folder Sync** — select any existing R2 folder via checkboxes to upload directly into it.
- **Create New Folders** directly from the frontend.
- **Optional File Renaming** before uploading.

### Admin Dashboard

- **Password-Protected Login** with secure `scrypt` hashing and HTTP-only signed session cookies.
- **R2 Folder Explorer** — browse all folders in your bucket.
- **Live Thumbnail Grid** — automatic image and video thumbnails with lazy loading.
- **Google Drive–Style Preview Modal** — view images, play videos/audio, and read PDFs/text files right in the browser, with direct download support.
- **File Management** — download or delete files from R2.
- **Account Controls** — change admin password anytime (automatically invalidates old sessions) and logout.

---

## 🛠️ Tech Stack

- **Backend:** Node.js, Express, `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner`
- **Frontend:** HTML5, CSS3 (Custom Properties), Vanilla JavaScript
- **Storage:** Cloudflare R2 (S3-Compatible Object Storage)

---

## 📋 Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- A [Cloudflare](https://dash.cloudflare.com/) account with **R2 Object Storage** enabled

---

## 🚀 Installation & Setup

### 1. Clone the repository

```bash
git clone https://github.com/Cyber-King-Web/R2-Cloud-Vault.git
cd r2-cloud-vault
```

### 2. Install dependencies

```bash
npm install
```

### 3. Configure environment variables

Copy `.env.example` to `.env` and fill in your Cloudflare R2 credentials:

```bash
cp .env.example .env
```

Edit `.env`:

```env
PORT=3000
R2_ACCOUNT_ID=your_32_char_cloudflare_account_id
R2_ACCESS_KEY_ID=your_r2_access_key_id
R2_SECRET_ACCESS_KEY=your_r2_secret_access_key
R2_BUCKET_NAME=your_bucket_name
INITIAL_ADMIN_PASSWORD=ChangeMe@123
MAX_FILE_SIZE_MB=500
```

---

## ☁️ Cloudflare R2 Configuration (Required)

### 1. Create an R2 API Token

1. Go to **Cloudflare Dashboard → R2 → Overview**.
2. Click **Manage** under **API Tokens** (right sidebar) → **Create Account API token**.
3. Set **Permissions** to **Object Read & Write**.
4. Under **Specify bucket(s)**, select **Apply to specific buckets only** and choose your bucket.
5. Copy the **Access Key ID** and **Secret Access Key** into your `.env` file.

### 2. Set Bucket CORS Policy

Direct browser uploads require CORS to be enabled on your R2 bucket:

1. Open your bucket in **R2 → Settings → CORS Policy**.
2. Click **Add CORS policy** (JSON tab) and paste:

```json
[
  {
    "AllowedOrigins": ["http://localhost:3000"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["Content-Type"],
    "ExposeHeaders": ["ETag"],
    "MaxAgeSeconds": 3600
  }
]
```

> **Note:** When deploying to production, add your live domain (e.g., `"https://vault.yourdomain.com"`) to `AllowedOrigins` without a trailing slash.

---

## ▶️ Run the Application

```bash
npm start
```

Open your browser and visit:

```text
http://localhost:3000
```

- Use the main page to select/create folders and upload files.
- Click **🔐 Admin Login** in the top-right corner and enter the password you set in `INITIAL_ADMIN_PASSWORD`.

---

## 🔒 Security Notes

- Never commit `.env` or the `data/` directory to version control (already excluded via `.gitignore`).
- If deploying publicly on the internet, consider adding rate-limiting, Cloudflare Turnstile, or an upload PIN to prevent unauthorized storage usage.

---

## 📄 License

This project is open-source and available under the [MIT License](LICENSE).
