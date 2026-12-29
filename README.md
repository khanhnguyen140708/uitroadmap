# UIT Roadmap

Bộ trang web tĩnh theo dõi học phần và lập kế hoạch học tập cho **Cử nhân ngành Kỹ thuật Máy tính — Khoá 21 (2026)**, Trường Đại học Công nghệ Thông tin (UIT — ĐHQG-HCM).

Nguồn CTĐT: https://portal.uit.edu.vn/chuong-trinh-dao-tao/cu-nhan-nganh-ky-thuat-may-tinh-khoa-21-2026

## Cấu trúc dự án (3 trang tách biệt)

```text
.
├── index.html          # Trang 1: Chương trình đào tạo (bảng môn học + lộ trình chuẩn 8 HK)
├── tracker.html        # Trang 2: Học phần theo học kỳ thực tế (Đã học / Đang học)
├── planner.html        # Trang 3: Dự kiến học phần kỳ sau (kéo thả + tính tổng TC)
├── css/
│   └── styles.css      # Giao diện Sáng / Tối, điều hướng tab, responsive
└── js/
    ├── data.js         # Dữ liệu CTĐT KTMT K21 (61 học phần, 128 TC)
    ├── store.js        # Lưu trữ localStorage dùng chung giữa 3 trang + Xuất/Nhập JSON
    ├── curriculum.js   # Logic trang Chương trình đào tạo
    ├── tracker.js      # Logic trang Học phần thực tế
    └── planner.js      # Logic trang Dự kiến kỳ sau
```

## Cách hoạt động giữa 3 trang

- **Chương trình đào tạo (`index.html`)**: xem tổng quan các khối kiến thức, lọc/tìm kiếm toàn bộ 61 học phần, xem trạng thái hiện tại từng môn, hoặc chuyển sang tab **Lộ trình chuẩn 8 học kỳ** và nhấn **Chép sang Dự kiến**.
- **Học phần thực tế (`tracker.html`)**: chỉ tập trung vào các kỳ đã học và đang học, tính tiến độ tích lũy thực tế (`/ 128 TC`) và số TC còn thiếu.
- **Dự kiến kỳ sau (`planner.html`)**: menu kéo thả kết hợp tìm kiếm không dấu, phân loại sẵn theo tính chất môn học, tự tính tổng TC + LT/TH, cảnh báo vượt `24 TC/kỳ`, thêm môn tự chọn tự do, và nút **Chốt sang thực tế →** khi đã đăng ký học phần.

Dữ liệu của cả 3 trang được đồng bộ tự động qua `localStorage` trên trình duyệt. Mở trực tiếp `index.html` bằng trình duyệt để sử dụng (không cần cài đặt server).
