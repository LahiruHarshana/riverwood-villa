# Cloudinary integration

Production uploads still use `CldUploadWidget` + existing preset. Automated tests and local e2e use synthetic URLs on localhost (no destructive Cloudinary API calls). Existing published image URLs remain authoritative for public pages.