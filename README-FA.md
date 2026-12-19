# نقشه جامع داروخانه‌های ایران (مستقل + قابل استفاده در وردپرس)

این پروژه شامل دیتابیس استخراج‌شده داروخانه‌های ایران و یک وب‌اپلیکیشن استاتیک (`HTML / CSS / JS / JSON`) با رابط کاربری **فارسی و راست‌به‌چپ (RTL)**، نقشه فارسی رایگان و بدون نیاز به API پولی است.

## ساختار فایل‌ها
- `app/index.html` — صفحه اصلی وب‌اپلیکیشن
- `app/css/style.css` — استایل‌های واکنش‌گرا (دسکتاپ + موبایل Bottom Sheet)
- `app/js/app.js` — منطق نقشه، موقعیت‌یابی مرورگر، جستجو، فیلترها و مسیریابی
- `app/data/pharmacies.json` — دیتابیس نهایی داروخانه‌ها (`۴,۴۹۹` داروخانه در ۳۱ استان)
- `data/pharmacies.csv` — نسخه CSV دیتابیس برای مشاهده یا ویرایش در اکسل
- `scripts/` — اسکریپت‌های پایتون برای به‌روزرسانی دیتابیس از OpenStreetMap و HDX

## ۱. اجرای مستقل (Standalone)
از آنجا که برنامه با `fetch("./data/pharmacies.json")` کار می‌کند، برای اجرا باید روی یک وب‌سرور (یا لوکال‌هاست) باز شود:
```powershell
cd d:\1\Pharmacy\app
python -m http.server 8080
```
سپس در مرورگر آدرس `http://localhost:8080` را باز کنید. (برای کارکردن **Geolocation مرورگر** روی دامنه واقعی، حتماً از `HTTPS` استفاده کنید.)

## ۲. قرار دادن در صفحات وردپرس (WordPress)
۱. پوشه `app` را به هاست وردپرس خود منتقل کنید (مثلاً در مسیر `/wp-content/uploads/pharmacy-map/`).
۲. در برگه یا نوشته وردپرس یک بلوک **Custom HTML** اضافه کرده و کد زیر را قرار دهید (ویژگی `allow="geolocation"` برای دسترسی به لوکیشن کاربر ضروری است):

```html
<iframe
  src="/wp-content/uploads/pharmacy-map/index.html"
  style="width: 100%; height: 78vh; min-height: 540px; border: 0; border-radius: 14px;"
  allow="geolocation"
  loading="lazy"
  title="نقشه داروخانه‌های ایران">
</iframe>
```

## ۳. به‌روزرسانی دیتابیس در آینده
برای دریافت جدیدترین داروخانه‌های ثبت‌شده در OpenStreetMap:
```powershell
python d:\1\Pharmacy\scripts\download_datasets.py
python d:\1\Pharmacy\scripts\extract_pbf.py
python d:\1\Pharmacy\scripts\build_database.py
```
