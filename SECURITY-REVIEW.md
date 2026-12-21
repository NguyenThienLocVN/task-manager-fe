# Báo cáo rà soát bảo mật

Ngày rà soát: 21/12/2026

## Phạm vi và giới hạn

Rà soát mã nguồn frontend đối với SQL injection, XSS và tải tệp độc hại.
Backend, cơ sở dữ liệu, kho lưu trữ và cấu hình triển khai không thuộc phạm
vi kiểm tra. Không thực hiện thử nghiệm tải tệp hoặc kiểm tra response header
trên hệ thống đang chạy.

Không có lỗ hổng khai thác được xác nhận trong phạm vi kiểm tra. Các điểm dưới
đây là rủi ro cần xác minh ở backend; kiểm tra phía frontend không phải là
ranh giới bảo mật.

## Các điểm cần xác minh

| # | Mức độ nếu thiếu kiểm soát backend | Vị trí | Nhận xét |
|---|---|---|---|
| 1 | Trung bình, ước lượng | [task-source.ts](src/lib/task-source.ts#L18) | Kiểm tra tệp nguồn công việc ở frontend dựa vào đuôi tên và kích thước. Tệp đổi tên có thể vượt qua kiểm tra này. |
| 2 | Trung bình, ước lượng | [IncomingDocuments.tsx](src/components/layout/cong-viec/van-ban-den/IncomingDocuments.tsx#L2131) | Giao diện tải văn bản đến không kiểm tra loại hoặc kích thước tệp trước khi gửi. |

Hai điểm trên chỉ trở thành rủi ro bảo mật thực tế nếu backend thiếu kiểm soát
phù hợp. Tài liệu dự án cho biết backend kiểm tra chữ ký tệp và cấu trúc
Office đối với tệp nguồn công việc, nhưng điều này chưa được xác minh bằng mã
backend hoặc thử nghiệm.

**Khuyến nghị:** Kiểm tra từng endpoint tải tệp ở backend: giới hạn kích
thước, chỉ cho phép loại cần thiết, xác thực chữ ký và nội dung, xử lý tệp
Office hoặc macro an toàn, đặt tên lưu trữ không do người dùng quyết định, và
cấu hình phân phối tệp an toàn. Cân nhắc quét mã độc theo yêu cầu triển khai.
Kiểm tra frontend có thể bổ sung trải nghiệm người dùng nhưng không thay thế
các kiểm soát này.

## SQL injection

Không phát hiện truy vấn SQL trực tiếp trong mã frontend được rà soát.
Frontend chuyển yêu cầu tới backend; không thể xác nhận backend sử dụng truy
vấn tham số hóa hoặc an toàn với SQL injection nếu không kiểm tra backend.

## XSS

Chưa phát hiện lỗ hổng XSS có đủ bằng chứng trong phạm vi rà soát. Bản xem
trước Word sử dụng DOMPurify và iframe sandbox; xem
[FilePreviewModal.tsx](src/components/common/FilePreviewModal.tsx#L137).
Chưa kiểm tra response header và cấu hình backend đang triển khai.
