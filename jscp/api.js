class BirthdayAPI {
    constructor() {
        this.baseURL = 'https://dearlove-backend.onrender.com/api/deargiftpro';
        this.currentWebsiteId = null;
    }
    
     // Upload ảnh lên R2
    async uploadImageToR2(base64, prefix = 'deargiftpro') {
        try {
            
            // Chuyển base64 thành file Blob
            function dataURLtoFile(dataurl, filename) {
                const arr = dataurl.split(',');
                const mime = arr[0].match(/:(.*?);/)[1];
                const bstr = atob(arr[1]);
                let n = bstr.length;
                const u8arr = new Uint8Array(n);
                while (n--) {
                    u8arr[n] = bstr.charCodeAt(n);
                }
                return new File([u8arr], filename, { type: mime });
            }

            const file = dataURLtoFile(base64, 'upload.png');
            const formData = new FormData();
            formData.append('file', file);
            if (prefix) {
                formData.append('prefix', prefix);
            }

            
            const res = await fetch('https://dearlove-backend.onrender.com/api/r2/upload', {
                method: 'POST',
                body: formData
            });
            
            const data = await res.json();
            
            if (data.success && data.data && data.data.url) {
                return data.data.url;
            }
            throw new Error('Upload ảnh thất bại');
        } catch (error) {
            throw error;
        }
    }

    // Chuyển file thành base64
    async fileToBase64(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = error => reject(error);
            reader.readAsDataURL(file);
        });
    }

    // Upload audio file lên R2
    async uploadAudioToR2(file, prefix = '') {
        try {
            // Nếu là base64 string, chuyển thành File object
            if (typeof file === 'string' && file.startsWith('data:')) {
                function dataURLtoFile(dataurl, filename) {
                    const arr = dataurl.split(',');
                    const mime = arr[0].match(/:(.*?);/)[1];
                    const bstr = atob(arr[1]);
                    let n = bstr.length;
                    const u8arr = new Uint8Array(n);
                    while (n--) {
                        u8arr[n] = bstr.charCodeAt(n);
                    }
                    return new File([u8arr], filename, { type: mime });
                }
                file = dataURLtoFile(file, 'upload.mp3');
            }

            const formData = new FormData();
            formData.append('audio', file);

            if (prefix) {
                formData.append('prefix', prefix);
            }

            const res = await fetch('https://dearlove-backend.onrender.com/api/r2/upload-audio', {
                method: 'POST',
                body: formData
            });
            
            const data = await res.json();
            
            if (data.success && data.data && data.data.url) {
                return data.data.url;
            }
            throw new Error('Upload âm thanh thất bại');
        } catch (error) {
            console.error('❌ [API] Error uploading audio:', error);
            throw error;
        }
    }


    // Tạo deargiftpro website mới với upload ảnh
    async createBirthdayWebsite(settings, status = 'Free') {
        try {
            
            // Validate settings
            if (!settings || typeof settings !== 'object') {
                throw new Error('Settings is required and must be an object');
            }
            
            // Tạo bản sao của settings để không thay đổi bản gốc
            const finalSettings = { ...settings };
            
            // Tạo payload
            const payload = {
                settings: finalSettings,
                status: status
            };
            
           
            
            const response = await fetch(`${this.baseURL}/deargiftpro-websites`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(payload)
            });
            
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`HTTP error! status: ${response.status}, message: ${errorText}`);
            }

            const result = await response.json();
            
            if (result.success) {
                this.currentWebsiteId = result.data.websiteId;
                
                // Lưu websiteId vào localStorage
                localStorage.setItem('deargiftproWebsiteId', this.currentWebsiteId);
                
                return {
                    success: true,
                    data: result.data,
                    websiteId: this.currentWebsiteId
                };
            } else {
                throw new Error(result.message || 'Không thể tạo website');
            }
        } catch (error) {
            console.error('❌ [API CATCH] Error creating birthday website:', error);
            
            return {
                success: false,
                error: error.message
            };
        }
    }

    // Lấy deargiftpro website theo websiteId
    async getBirthdayWebsiteByWebsiteId(websiteId) {
        try {
            
            const response = await fetch(`${this.baseURL}/deargiftpro-websites/website/${websiteId}`);
            
       
            
            if (!response.ok) {
                const errorText = await response.text();
                throw new Error(`HTTP error! status: ${response.status}`);
            }

            const result = await response.json();
            
            if (result.success) {
                return {
                    success: true,
                    data: result.data
                };
            } else {
                console.error('❌ [API GET ERROR] API returned success=false:', result.message);
                throw new Error(result.message || 'Không tìm thấy website');
            }
        } catch (error) {
            console.error('❌ [API GET CATCH] Error fetching birthday website:', error);
            return {
                success: false,
                error: error.message
            };
        }
    }

   

    // Tạo URL chia sẻ
    createShareableURL(websiteId) {
        const currentURL = window.location.origin + window.location.pathname;
        const shareableURL = `${currentURL}?websiteId=${websiteId}`;
        return shareableURL;
    }

    // Lấy websiteId từ URL
    getWebsiteIdFromURL() {
        const urlParams = new URLSearchParams(window.location.search);
        const websiteId = urlParams.get('websiteId');
        return websiteId;
    }

    // Lấy websiteId hiện tại
    getCurrentWebsiteId() {
        const currentId = this.currentWebsiteId || localStorage.getItem('deargiftproWebsiteId');
        return currentId;
    }

    // Xóa websiteId khỏi localStorage
    clearWebsiteId() {
        localStorage.removeItem('deargiftproWebsiteId');
        this.currentWebsiteId = null;
    }
}

// Khởi tạo API instance
const birthdayAPI = new BirthdayAPI();
window.birthdayAPI = birthdayAPI;