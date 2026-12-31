# bcdt · Báo cáo Doanh thu

Trình duyệt → Cloudflare Worker (đăng nhập Google) → Apps Script → Google Sheet + Drive

| File | Việc |
|---|---|
| `wrangler.jsonc` | Cấu hình Worker `bcdt` |
| `src/worker.js` | Đăng nhập, phiên 12 giờ, chuyển yêu cầu sang Apps Script |
| `public/` | Giao diện nhập báo cáo và Dashboard |
| `apps-script/Code.gs` | API đọc/ghi Sheet, tải ảnh lên Drive |

Tạo một chuỗi bí mật ngẫu nhiên cho `API_SECRET` và một chuỗi khác cho `SESSION_SECRET`
(mỗi chuỗi từ 32 ký tự). Không ghi chúng vào GitHub.

## 1. Apps Script
1. Sao lưu code cũ. Thay `Code.gs` bằng `apps-script/Code.gs`. `index.html`, `dashboard.html` không còn dùng.
2. Project Settings → Script Properties: thêm `API_SECRET`.
3. Chọn hàm `setup` → Run → cấp quyền.
4. Deploy → Manage deployments → sửa bản hiện tại (giữ nguyên URL) → Version: **New version**,
   Execute as: **Me**, Who has access: **Anyone**.

Lưu ý: bước 4 làm link cũ ngừng hoạt động (chỉ còn trang chuyển hướng). Nên làm ngay trước khi đưa bản mới vào dùng.

## 2. GitHub
Tạo repo **private** tên `bcdt`, rồi trong thư mục đã giải nén:

    git init
    git add .
    git commit -m "Báo cáo doanh thu trên Cloudflare Worker"
    git branch -M main
    git remote add origin https://github.com/<tài-khoản>/bcdt.git
    git push -u origin main

## 3. Cloudflare
1. Workers & Pages → Create → Import a repository → chọn `bcdt`.
   Tên Worker: `bcdt`, deploy command: `npx wrangler deploy`.
2. Worker `bcdt` → Settings → Variables and Secrets: thêm 2 **Secret**:
   `API_SECRET` (giống bên Apps Script) và `SESSION_SECRET`.
3. Từ đây mỗi lần push lên `main` sẽ tự deploy.

## 4. Google Cloud Console
APIs & Services → Credentials → OAuth Client ID đang dùng → **Authorized JavaScript origins**:
thêm `https://bcdt.manhnt-vh.workers.dev`.
