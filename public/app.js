// ================= STATE =================
let folders = [];
let selectedUploadFolder = ''; // '' = Root
let uploadQueue = []; // { id, file, customName, status, progress }
let isUploading = false;
let currentAdminFolder = '';

// ================= DOM REFS =================
const themeToggleBtn = document.getElementById('themeToggleBtn');
const themeIcon = document.getElementById('themeIcon');
const themeLabel = document.getElementById('themeLabel');

const uploaderView = document.getElementById('uploaderView');
const adminView = document.getElementById('adminView');

const folderListEl = document.getElementById('folderList');
const selectedFolderBadge = document.getElementById('selectedFolderBadge');
const createFolderForm = document.getElementById('createFolderForm');
const newFolderInput = document.getElementById('newFolderInput');
const refreshFoldersBtn = document.getElementById('refreshFoldersBtn');

const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const fileQueueEl = document.getElementById('fileQueue');
const uploadBtn = document.getElementById('uploadBtn');
const uploadBtnText = document.getElementById('uploadBtnText');
const clearQueueBtn = document.getElementById('clearQueueBtn');

const openAdminBtn = document.getElementById('openAdminBtn');
const backToUploadBtn = document.getElementById('backToUploadBtn');
const logoutBtn = document.getElementById('logoutBtn');
const changePassOpenBtn = document.getElementById('changePassOpenBtn');
const adminRefreshBtn = document.getElementById('adminRefreshBtn');
const adminFolderListEl = document.getElementById('adminFolderList');
const adminFilesGridEl = document.getElementById('adminFilesGrid');
const currentAdminFolderTitle = document.getElementById('currentAdminFolderTitle');
const adminFileCount = document.getElementById('adminFileCount');

const loginModal = document.getElementById('loginModal');
const loginForm = document.getElementById('loginForm');
const adminPasswordInput = document.getElementById('adminPasswordInput');
const loginError = document.getElementById('loginError');

const changePassModal = document.getElementById('changePassModal');
const changePassForm = document.getElementById('changePassForm');
const changePassMsg = document.getElementById('changePassMsg');

const previewModal = document.getElementById('previewModal');
const previewFileName = document.getElementById('previewFileName');
const previewFileMeta = document.getElementById('previewFileMeta');
const previewDownloadBtn = document.getElementById('previewDownloadBtn');
const previewBody = document.getElementById('previewBody');
const toastEl = document.getElementById('toast');

// ================= UTILITIES =================
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(window._toastTimer);
  window._toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 3200);
}

function formatBytes(bytes) {
  if (!bytes) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(i ? 1 : 0)} ${sizes[i]}`;
}

function getFileIcon(name) {
  const ext = name.split('.').pop().toLowerCase();
  if (['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(ext)) return '🎬';
  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg'].includes(ext)) return '🖼️';
  if (ext === 'pdf') return '📕';
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return '🗜️';
  if (['mp3', 'wav', 'ogg', 'm4a'].includes(ext)) return '🎵';
  if (['doc', 'docx', 'txt', 'md', 'csv', 'xlsx'].includes(ext)) return '📄';
  return '📦';
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[m]));
}

// ================= DARK / LIGHT THEME =================
function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem('r2_theme', theme);
  themeIcon.textContent = theme === 'dark' ? '☀️' : '🌙';
  themeLabel.textContent = theme === 'dark' ? 'Light' : 'Dark';
}

applyTheme(localStorage.getItem('r2_theme') || 'dark');
themeToggleBtn.addEventListener('click', () => {
  const current = document.documentElement.getAttribute('data-theme');
  applyTheme(current === 'dark' ? 'light' : 'dark');
});

// ================= MODAL CLOSE HANDLERS =================
document.querySelectorAll('[data-close]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const modal = document.getElementById(btn.dataset.close);
    modal.classList.add('hidden');
    if (btn.dataset.close === 'previewModal') previewBody.innerHTML = '';
  });
});

// ================= R2 FOLDERS (FRONTEND) =================
async function fetchFolders() {
  try {
    const res = await fetch('/api/folders');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    folders = data.folders || [];
    renderUploadFolders();
  } catch (err) {
    folderListEl.innerHTML = `<div class="error-text">${escapeHtml(err.message)}</div>`;
  }
}

function renderUploadFolders() {
  const allOptions = [{ value: '', label: 'Root (Main Bucket)' }].concat(
    folders.map((f) => ({ value: f, label: f }))
  );

  folderListEl.innerHTML = allOptions
    .map((item) => {
      const checked = selectedUploadFolder === item.value;
      return `
        <label class="folder-item ${checked ? 'active' : ''}">
          <input type="checkbox" data-folder="${escapeHtml(item.value)}" ${checked ? 'checked' : ''} />
          <span>📁</span>
          <span class="folder-name" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</span>
        </label>
      `;
    })
    .join('');

  folderListEl.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
    cb.addEventListener('change', () => {
      selectedUploadFolder = cb.dataset.folder;
      selectedFolderBadge.textContent = `📁 ${selectedUploadFolder || 'Root (Main Bucket)'}`;
      renderUploadFolders();
    });
  });
}

createFolderForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const folderName = newFolderInput.value.trim();
  if (!folderName) return;

  try {
    const res = await fetch('/api/folders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ folderName }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    newFolderInput.value = '';
    selectedUploadFolder = data.folder;
    selectedFolderBadge.textContent = `📁 ${selectedUploadFolder}`;
    await fetchFolders();
    showToast(`Folder "${data.folder}" create aur select ho gaya!`);
  } catch (err) {
    showToast(`Error: ${err.message}`);
  }
});

refreshFoldersBtn.addEventListener('click', fetchFolders);

// ================= FILE SELECTION & OPTIONAL RENAME =================
dropZone.addEventListener('click', () => fileInput.click());

dropZone.addEventListener('dragover', (e) => {
  e.preventDefault();
  dropZone.classList.add('dragover');
});

dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));

dropZone.addEventListener('drop', (e) => {
  e.preventDefault();
  dropZone.classList.remove('dragover');
  addFilesToQueue(e.dataTransfer.files);
});

fileInput.addEventListener('change', (e) => {
  addFilesToQueue(e.target.files);
  fileInput.value = '';
});

function addFilesToQueue(fileList) {
  Array.from(fileList).forEach((file) => {
    uploadQueue.push({
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
      file,
      customName: file.name,
      status: 'ready',
      progress: 0,
      message: 'Ready to upload',
    });
  });
  renderQueue();
}

function renderQueue() {
  if (!uploadQueue.length) {
    fileQueueEl.innerHTML = '';
    uploadBtn.disabled = true;
    clearQueueBtn.classList.add('hidden');
    return;
  }

  clearQueueBtn.classList.remove('hidden');
  uploadBtn.disabled = isUploading || !uploadQueue.some((q) => q.status === 'ready' || q.status === 'error');

  fileQueueEl.innerHTML = uploadQueue
    .map((item) => {
      const fillClass = item.status === 'done' ? 'done' : item.status === 'error' ? 'error' : '';
      return `
        <div class="queue-item" id="q-${item.id}">
          <div class="queue-top">
            <span>${getFileIcon(item.customName)}</span>
            <input
              type="text"
              class="rename-input"
              value="${escapeHtml(item.customName)}"
              data-rename-id="${item.id}"
              title="Optional: Upload se pehle file rename karein"
              ${item.status !== 'ready' ? 'disabled' : ''}
            />
            <span class="file-meta">${formatBytes(item.file.size)}</span>
            ${
              item.status === 'ready'
                ? `<button class="btn btn-sm btn-ghost" data-remove-id="${item.id}">✕</button>`
                : ''
            }
          </div>
          <div class="progress-track">
            <div class="progress-fill ${fillClass}" id="bar-${item.id}" style="width: ${item.progress}%"></div>
          </div>
          <div class="progress-info">
            <span id="msg-${item.id}">${escapeHtml(item.message)}</span>
            <span id="pct-${item.id}">${item.progress}%</span>
          </div>
        </div>
      `;
    })
    .join('');

  fileQueueEl.querySelectorAll('[data-rename-id]').forEach((input) => {
    input.addEventListener('input', () => {
      const found = uploadQueue.find((q) => q.id === input.dataset.renameId);
      if (found) found.customName = input.value;
    });
  });

  fileQueueEl.querySelectorAll('[data-remove-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      uploadQueue = uploadQueue.filter((q) => q.id !== btn.dataset.removeId);
      renderQueue();
    });
  });
}

clearQueueBtn.addEventListener('click', () => {
  if (isUploading) return;
  uploadQueue = [];
  renderQueue();
});

// ================= DIRECT UPLOAD TO R2 WITH PROGRESS =================
async function uploadSingleFile(item) {
  const finalName = item.customName.trim() || item.file.name;
  item.status = 'uploading';
  item.message = 'Upload URL generate ho raha hai...';
  updateProgressUI(item);

  const presignRes = await fetch('/api/upload-url', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      folder: selectedUploadFolder,
      fileName: finalName,
      contentType: item.file.type || 'application/octet-stream',
      fileSize: item.file.size,
    }),
  });

  const presignData = await presignRes.json();
  if (!presignRes.ok) throw new Error(presignData.error || 'Presign failed');

  await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', presignData.uploadUrl);
    xhr.setRequestHeader('Content-Type', presignData.contentType);

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) {
        item.progress = Math.round((e.loaded / e.total) * 100);
        item.message = `Uploading... (${formatBytes(e.loaded)} / ${formatBytes(e.total)})`;
        updateProgressUI(item);
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        item.status = 'done';
        item.progress = 100;
        item.message = `✅ Uploaded to ${selectedUploadFolder || 'Root'}`;
        updateProgressUI(item);
        resolve();
      } else {
        reject(new Error(`R2 Upload failed (HTTP ${xhr.status}). Bucket CORS check karein.`));
      }
    };

    xhr.onerror = () => reject(new Error('Network/CORS error during R2 upload.'));
    xhr.send(item.file);
  });
}

function updateProgressUI(item) {
  const bar = document.getElementById(`bar-${item.id}`);
  const msg = document.getElementById(`msg-${item.id}`);
  const pct = document.getElementById(`pct-${item.id}`);
  if (!bar) return;

  bar.style.width = `${item.progress}%`;
  bar.classList.remove('done', 'error');
  if (item.status === 'done') bar.classList.add('done');
  if (item.status === 'error') bar.classList.add('error');
  msg.textContent = item.message;
  pct.textContent = `${item.progress}%`;
}

uploadBtn.addEventListener('click', async () => {
  const pending = uploadQueue.filter((q) => q.status === 'ready' || q.status === 'error');
  if (!pending.length || isUploading) return;

  isUploading = true;
  uploadBtn.disabled = true;
  uploadBtn.classList.add('uploading');
  uploadBtnText.textContent = 'Uploading...';
  renderQueue();

  // Upload all selected files concurrently
  await Promise.all(
    pending.map(async (item) => {
      try {
        await uploadSingleFile(item);
      } catch (err) {
        item.status = 'error';
        item.message = `❌ ${err.message}`;
        updateProgressUI(item);
      }
    })
  );

  isUploading = false;
  uploadBtn.classList.remove('uploading');
  uploadBtnText.textContent = 'Upload to R2 Cloud';
  renderQueue();
  showToast('Upload process complete!');
});

// ================= ADMIN AUTH & DASHBOARD =================
openAdminBtn.addEventListener('click', async () => {
  const res = await fetch('/api/admin/me');
  const data = await res.json();
  if (data.authenticated) {
    showAdminDashboard();
  } else {
    loginError.classList.add('hidden');
    adminPasswordInput.value = '';
    loginModal.classList.remove('hidden');
    adminPasswordInput.focus();
  }
});

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  loginError.classList.add('hidden');

  const res = await fetch('/api/admin/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: adminPasswordInput.value }),
  });
  const data = await res.json();

  if (!res.ok) {
    loginError.textContent = data.error;
    loginError.classList.remove('hidden');
    return;
  }

  loginModal.classList.add('hidden');
  showAdminDashboard();
  showToast('Admin login successful!');
});

backToUploadBtn.addEventListener('click', () => {
  adminView.classList.add('hidden');
  uploaderView.classList.remove('hidden');
  fetchFolders();
});

logoutBtn.addEventListener('click', async () => {
  await fetch('/api/admin/logout', { method: 'POST' });
  adminView.classList.add('hidden');
  uploaderView.classList.remove('hidden');
  showToast('Logged out!');
});

changePassOpenBtn.addEventListener('click', () => {
  changePassForm.reset();
  changePassMsg.classList.add('hidden');
  changePassModal.classList.remove('hidden');
});

changePassForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const currentPassword = document.getElementById('currentPassInput').value;
  const newPassword = document.getElementById('newPassInput').value;
  const confirmPassword = document.getElementById('confirmPassInput').value;

  changePassMsg.classList.remove('hidden', 'error-text', 'success-text');

  if (newPassword !== confirmPassword) {
    changePassMsg.textContent = 'New password aur Confirm password match nahi kar rahe.';
    changePassMsg.classList.add('error-text');
    return;
  }

  const res = await fetch('/api/admin/change-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  const data = await res.json();

  if (!res.ok) {
    changePassMsg.textContent = data.error;
    changePassMsg.classList.add('error-text');
    return;
  }

  changePassMsg.textContent = '✅ Password successfully update ho gaya!';
  changePassMsg.classList.add('success-text');
  changePassForm.reset();
});

async function showAdminDashboard() {
  uploaderView.classList.add('hidden');
  adminView.classList.remove('hidden');
  await fetchFolders();
  renderAdminFolders();
  loadAdminFolderFiles(currentAdminFolder);
}

adminRefreshBtn.addEventListener('click', async () => {
  await fetchFolders();
  renderAdminFolders();
  loadAdminFolderFiles(currentAdminFolder);
});

function renderAdminFolders() {
  const all = [{ value: '', label: 'Root (Main Bucket)' }].concat(
    folders.map((f) => ({ value: f, label: f }))
  );

  adminFolderListEl.innerHTML = all
    .map(
      (f) => `
      <li>
        <button class="admin-folder-btn ${currentAdminFolder === f.value ? 'active' : ''}" data-admin-folder="${escapeHtml(f.value)}">
          📁 <span>${escapeHtml(f.label)}</span>
        </button>
      </li>
    `
    )
    .join('');

  adminFolderListEl.querySelectorAll('[data-admin-folder]').forEach((btn) => {
    btn.addEventListener('click', () => {
      currentAdminFolder = btn.dataset.adminFolder;
      renderAdminFolders();
      loadAdminFolderFiles(currentAdminFolder);
    });
  });
}

async function loadAdminFolderFiles(folder) {
  currentAdminFolderTitle.textContent = `📁 ${folder || 'Root (Main Bucket)'}`;
  adminFilesGridEl.innerHTML = '<div class="muted">Files load ho rahi hain...</div>';

  const res = await fetch(`/api/admin/files?folder=${encodeURIComponent(folder)}`);
  if (res.status === 401) {
    adminView.classList.add('hidden');
    uploaderView.classList.remove('hidden');
    showToast('Session expired. Dobara login karein.');
    return;
  }

  const data = await res.json();
  const files = data.files || [];
  adminFileCount.textContent = `${files.length} file${files.length === 1 ? '' : 's'}`;

  if (!files.length) {
    adminFilesGridEl.innerHTML = '<div class="muted">Is folder me abhi koi file nahi hai.</div>';
    return;
  }

  adminFilesGridEl.innerHTML = files
    .map((file) => {
      let thumbMarkup = '';
      if (file.thumbType === 'image' && file.thumbUrl) {
        thumbMarkup = `<img src="${escapeHtml(file.thumbUrl)}" alt="${escapeHtml(file.name)}" loading="lazy" decoding="async" />`;
      } else if (file.thumbType === 'video' && file.thumbUrl) {
        thumbMarkup = `
          <video src="${escapeHtml(file.thumbUrl)}#t=0.5" preload="metadata" muted playsinline></video>
          <span class="video-play-badge">▶</span>
        `;
      } else {
        thumbMarkup = `
          <div class="thumb-doc-placeholder">
            <span class="file-type-icon">${getFileIcon(file.name)}</span>
            <span class="ext-pill">${escapeHtml(file.ext || 'FILE')}</span>
          </div>
        `;
      }

      return `
        <div class="file-card">
          <div
            class="file-thumb-box"
            title="Click to preview"
            data-preview-key="${escapeHtml(file.key)}"
            data-file-name="${escapeHtml(file.name)}"
            data-file-size="${file.size}"
          >
            ${thumbMarkup}
          </div>
          <div class="file-card-footer">
            <div class="file-card-name" title="${escapeHtml(file.name)}">${escapeHtml(file.name)}</div>
            <div class="file-card-bottom">
              <span class="muted small">${formatBytes(file.size)}</span>
              <div class="file-card-actions">
                <button class="btn btn-secondary btn-sm" data-download-key="${escapeHtml(file.key)}" title="Download">⬇</button>
                <button class="btn btn-ghost btn-sm" data-delete-key="${escapeHtml(file.key)}" title="Delete">🗑️</button>
              </div>
            </div>
          </div>
        </div>
      `;
    })
    .join('');

  adminFilesGridEl.querySelectorAll('[data-preview-key]').forEach((el) => {
    el.addEventListener('click', () =>
      openPreviewModal(el.dataset.previewKey, el.dataset.fileName, Number(el.dataset.fileSize))
    );
  });

  adminFilesGridEl.querySelectorAll('[data-download-key]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const r = await fetch(`/api/admin/file-url?key=${encodeURIComponent(btn.dataset.downloadKey)}&mode=download`);
      const d = await r.json();
      if (d.url) window.open(d.url, '_blank');
    });
  });

  adminFilesGridEl.querySelectorAll('[data-delete-key]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Kya aap sach me ye file R2 se delete karna chahte hain?')) return;
      const r = await fetch('/api/admin/file', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: btn.dataset.deleteKey }),
      });
      if (r.ok) {
        showToast('File delete ho gayi.');
        loadAdminFolderFiles(currentAdminFolder);
      }
    });
  });
}

// ================= GOOGLE DRIVE STYLE PREVIEW =================
async function openPreviewModal(key, name, size) {
  previewFileName.textContent = name;
  previewFileMeta.textContent = formatBytes(size);
  previewBody.innerHTML = '<div class="muted">Preview load ho raha hai...</div>';
  previewModal.classList.remove('hidden');

  const [prevRes, dlRes] = await Promise.all([
    fetch(`/api/admin/file-url?key=${encodeURIComponent(key)}&mode=preview`),
    fetch(`/api/admin/file-url?key=${encodeURIComponent(key)}&mode=download`),
  ]);

  const prevData = await prevRes.json();
  const dlData = await dlRes.json();
  previewDownloadBtn.href = dlData.url || '#';

  const url = prevData.url;
  const ext = name.split('.').pop().toLowerCase();

  if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp'].includes(ext)) {
    previewBody.innerHTML = `<img src="${url}" alt="${escapeHtml(name)}" />`;
  } else if (['mp4', 'webm', 'ogg', 'mov'].includes(ext)) {
    previewBody.innerHTML = `<video src="${url}" controls autoplay></video>`;
  } else if (['mp3', 'wav', 'ogg', 'm4a', 'aac'].includes(ext)) {
    previewBody.innerHTML = `<audio src="${url}" controls autoplay></audio>`;
  } else if (ext === 'pdf') {
    previewBody.innerHTML = `<iframe src="${url}"></iframe>`;
  } else if (['txt', 'json', 'md', 'csv', 'log'].includes(ext)) {
    previewBody.innerHTML = `<iframe src="${url}"></iframe>`;
  } else {
    previewBody.innerHTML = `
      <div class="preview-fallback">
        <div style="font-size:3rem">${getFileIcon(name)}</div>
        <p><strong>${escapeHtml(name)}</strong> ka browser preview supported nahi hai.</p>
        <a href="${dlData.url}" class="btn btn-primary" download>⬇ Direct Download Karein</a>
      </div>
    `;
  }
}

// ================= INIT =================
fetchFolders();