# Hướng dẫn chi tiết A–Z: Tạo file `.ipa` và cài lên iPhone (trên Windows, không cần Mac)

Làm lần lượt đúng 4 phần dưới đây. Thời gian thực hiện khoảng 10–15 phút ở lần đầu.

---

## Phần 1: Đưa bộ code lên GitHub (Miễn phí)

### Bước 1.1: Tạo kho lưu trữ (Repository) trên GitHub
1. Truy cập https://github.com và đăng nhập (hoặc đăng ký tài khoản miễn phí nếu chưa có).
2. Bấm dấu **`+`** ở góc trên bên phải → chọn **New repository**.
3. Đặt tên tại ô **Repository name**, ví dụ: `cpqt-quest-ios`.
4. Chọn **Private** (riêng tư, chỉ mình bạn thấy) hoặc **Public** đều được.
5. Bấm nút xanh **Create repository**.

### Bước 1.2: Tải thư mục `cpqt-10-ngay` lên GitHub
Bạn chọn **1 trong 2 cách** dưới đây (Cách 1 dễ nhất nếu chưa cài Git):

#### Cách 1: Tải trực tiếp bằng trình duyệt (Không cần gõ lệnh)
1. Ở trang repo vừa tạo, bấm dòng chữ **`uploading an existing file`**.
2. Mở thư mục `C:\Users\Admin\.gemini\antigravity\scratch\cpqt-10-ngay` trên Windows.
3. Nhấn `Ctrl + A` để chọn **tất cả** tệp và thư mục bên trong (gồm `.github`, `.gitignore`, `assets`, `data`, `scripts`, `app.js`, `capacitor.config.json`, `index.html`, `manifest.webmanifest`, `package.json`, `pixel-bg.js`, `styles.css`, `sw.js`...).
4. Kéo thả toàn bộ vào khung trên trang GitHub.
5. Đợi tải lên xong hết → kéo xuống dưới bấm nút xanh **Commit changes**.

> **Kiểm tra quan trọng:** Sau khi Commit xong, nhìn danh sách file trên GitHub phải thấy thư mục **`.github`** (bên trong có `workflows/build-ipa.yml`). Nếu không thấy `.github`, bấm **Add file → Create new file**, gõ tên `.github/workflows/build-ipa.yml`, rồi copy toàn bộ nội dung file `build-ipa.yml` từ máy tính dán vào và bấm **Commit changes**.

#### Cách 2: Dùng GitHub Desktop (Nhanh và không lo sót thư mục ẩn)
1. Tải và cài **GitHub Desktop** tại https://desktop.github.com rồi đăng nhập tài khoản GitHub.
2. Chọn **File → Add Local Repository...** → chọn thư mục `C:\Users\Admin\.gemini\antigravity\scratch\cpqt-10-ngay`.
3. Nếu hiện thông báo tạo repo, bấm **Create a repository** → bấm **Publish repository**.

---

## Phần 2: Cho máy Mac đám mây tự build ra file `.ipa`

1. Ở trang repository của bạn trên GitHub, bấm vào tab **Actions** ở thanh menu phía trên.
2. Nếu đây là lần đầu chạy workflow ở repo này và thấy thông báo xác nhận, bấm nút xanh **I understand my workflows, go ahead and enable them**.
3. Ở cột bên trái, bấm chọn **`Build CPQT Quest iOS (.ipa)`**.
4. Nếu thấy có một dòng đang chạy (chấm tròn màu vàng xoay xoay) thì chỉ cần chờ; nếu chưa có dòng nào, bấm nút **Run workflow** (bên phải) → bấm nút xanh **Run workflow**.
5. Chờ khoảng **3–5 phút** để máy Mac đám mây chạy xong hết các bước và chuyển sang dấu tích xanh **✅**.
6. Bấm vào dòng chạy vừa hoàn thành đó → cuộn xuống tận dưới cùng tìm mục **Artifacts**.
7. Bấm vào **`CPQT-Quest-iOS-IPA`** để tải file `.zip` về máy Windows.
8. Giải nén file `.zip` đó ra, bạn sẽ nhận được file **`CPQT-Quest-iOS.ipa`**.

---

## Phần 3: Cài file `CPQT-Quest-iOS.ipa` lên iPhone từ Windows

### Bước 3.1: Chuẩn bị công cụ trên Windows (chỉ cài 1 lần)
1. **iTunes (bản cài trực tiếp từ web Apple — KHÔNG dùng bản từ Microsoft Store)**:
   - Tải iTunes for Windows (64-bit) trực tiếp tại trang chủ Apple hoặc link trong hướng dẫn của Sideloadly rồi cài đặt.
2. **Sideloadly**:
   - Tải tại https://sideloadly.io (bản Windows 64-bit) và cài đặt.

### Bước 3.2: Chép app vào iPhone
1. Cắm cáp USB kết nối iPhone với máy tính Windows.
2. Mở khóa màn hình iPhone; nếu hiện bảng *"Tin cậy máy tính này?"* → bấm **Tin cậy (Trust)** và nhập mật mã iPhone.
3. Mở phần mềm **Sideloadly** trên Windows:
   - Mục **iDevice**: kiểm tra đã hiện tên iPhone của bạn.
   - Kéo thả file **`CPQT-Quest-iOS.ipa`** vào biểu tượng ô vuông **IPA** bên trái.
   - Mục **Apple ID**: nhập email Apple ID của bạn (có thể dùng Apple ID chính hoặc tạo 1 Apple ID phụ miễn phí).
   - Bấm nút **Start**.
4. Nhập **mật khẩu Apple ID** và **mã xác thực 6 số** (gửi về iPhone) nếu được hỏi.
5. Chờ thanh tiến trình chạy đến chữ **`Done`** (~30–60 giây). Lúc này biểu tượng **CPQT Quest** đã hiện trên màn hình chính iPhone!

---

## Phần 4: Cấp quyền mở app trên iPhone (Bắt buộc ở lần đầu)

Khi mới cài xong, chạm vào icon **CPQT Quest** sẽ chưa mở được ngay mà cần bật 2 mục sau trên iPhone:

1. **Tin cậy nhà phát triển**:
   - Mở **Cài đặt (Settings)** → **Cài đặt chung (General)** → **Quản lý VPN & Thiết bị (VPN & Device Management)**.
   - Chạm vào email **Apple ID** của bạn ở mục *Ứng dụng nhà phát triển* → bấm **Tin cậy "..."** → bấm **Tin cậy**.
2. **Bật Chế độ nhà phát triển (với iPhone chạy iOS 16 trở lên)**:
   - Mở **Cài đặt (Settings)** → **Quyền riêng tư & Bảo mật (Privacy & Security)** → cuộn xuống dưới cùng chọn **Chế độ nhà phát triển (Developer Mode)** → gạt **Bật**.
   - iPhone sẽ hỏi khởi động lại máy → bấm **Khởi động lại**, sau khi máy lên bấm **Bật** lần nữa và nhập mật mã.

Sau 2 bước này, bạn mở **CPQT Quest** dùng bình thường: full màn hình, không qua Safari, chuyển cảnh Slide 60fps, rung phản hồi Haptics và học offline 100% mọi lúc mọi nơi!

---

## Lưu ý khi sử dụng lâu dài (Giới hạn 7 ngày của Apple ID miễn phí)
- Nếu dùng tài khoản Apple ID miễn phí (không mua gói 99 USD/năm), chứng chỉ cài đặt của Apple có hiệu lực **7 ngày**.
- Đến ngày thứ 7 (hoặc khi mở app thấy báo không khả dụng), bạn **KHÔNG XÓA APP CŨ**: chỉ cần cắm cáp mở Sideloadly cài đè lại chính file `CPQT-Quest-iOS.ipa` với cùng Apple ID đó → **toàn bộ tiến độ học, XP và câu hỏi đã tự sửa trên iPhone vẫn còn nguyên**.
- *(Mẹo nâng cao: Nếu muốn tự gia hạn qua Wi-Fi không cần cắm cáp vào máy tính mỗi tuần, bạn có thể tìm hiểu cài qua **SideStore** tại https://sidestore.io).*
