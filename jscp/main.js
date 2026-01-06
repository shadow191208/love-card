// WebSocket Configuration
const SOCKET_CONFIG = {
  TIMEOUT: 20000,
  RECONNECTION_ATTEMPTS: 5,
  RECONNECTION_DELAY: 1000,
  PAYMENT_TIMEOUT: 300000
};

/**
 * Socket Manager Class - Quản lý WebSocket connection
 */
class SocketManager {
  constructor() {
    this.socket = null;
    this.currentOrder = null;
    this.eventHandlers = new Map();
    this.isConnected = false;
  }

  /**
   * Khởi tạo WebSocket connection
   */
  init() {
    try {
      this.socket = io(`https://dearlove-backend.onrender.com`, {
        transports: ['websocket', 'polling'],
        timeout: SOCKET_CONFIG.TIMEOUT,
        reconnection: true,
        reconnectionDelay: SOCKET_CONFIG.RECONNECTION_DELAY,
        reconnectionAttempts: SOCKET_CONFIG.RECONNECTION_ATTEMPTS
      });

      this._setupEventListeners();
      return this.socket;
    } catch (error) {
      console.error('Lỗi khởi tạo WebSocket:', error);
      return null;
    }
  }

  /**
   * Thiết lập event listeners
   */
  _setupEventListeners() {
    if (!this.socket) return;

    this.socket.on('connect', () => {
      this.isConnected = true;
      this._handleReconnection();
    });

    this.socket.on('disconnect', () => {
      this.isConnected = false;
    });

    this.socket.on('connect_error', (error) => {
      console.error('🔌 WebSocket connection error:', error);
      this.isConnected = false;
    });
  }

  /**
   * Xử lý kết nối lại khi reconnect
   */
  _handleReconnection() {
    const currentOrderCode = localStorage.getItem('current_order_code');
    const isPaymentInProgress = localStorage.getItem('payment_in_progress') === 'true';
    
    if (currentOrderCode && isPaymentInProgress) {
      this.joinOrder(currentOrderCode);
    }
  }

  /**
   * Join vào room theo dõi order
   */
  joinOrder(orderCode) {
    if (!this.socket || !this.isConnected) {
      console.error('❌ Socket chưa kết nối');
      return false;
    }

    // Leave room cũ nếu có
    if (this.currentOrder && this.currentOrder !== orderCode) {
      this.leaveOrder(this.currentOrder);
    }

    this.socket.emit('join-order', orderCode);
    this.currentOrder = orderCode;
    return true;
  }

  /**
   * Leave khỏi room
   */
  leaveOrder(orderCode) {
    if (!this.socket || !this.isConnected) return;

    this.socket.emit('leave-order', orderCode);
    if (this.currentOrder === orderCode) {
      this.currentOrder = null;
    }
  }

  /**
   * Đăng ký event handler với cleanup
   */
  on(event, handler) {
    if (!this.socket) return;

    // Lưu handler để có thể remove sau
    if (!this.eventHandlers.has(event)) {
      this.eventHandlers.set(event, []);
    }
    this.eventHandlers.get(event).push(handler);

    this.socket.on(event, handler);
  }

  /**
   * Remove event handler
   */
  off(event, handler) {
    if (!this.socket) return;

    this.socket.off(event, handler);
    
    if (this.eventHandlers.has(event)) {
      const handlers = this.eventHandlers.get(event);
      const index = handlers.indexOf(handler);
      if (index > -1) {
        handlers.splice(index, 1);
      }
    }
  }

  /**
   * Cleanup tất cả event handlers
   */
  cleanup() {
    if (!this.socket) return;

    // Remove tất cả event handlers
    for (const [event, handlers] of this.eventHandlers) {
      handlers.forEach(handler => {
        this.socket.off(event, handler);
      });
    }
    this.eventHandlers.clear();

    // Leave current order
    if (this.currentOrder) {
      this.leaveOrder(this.currentOrder);
    }

    this.socket.disconnect();
    this.socket = null;
    this.currentOrder = null;
    this.isConnected = false;
  }

  /**
   * Kiểm tra trạng thái kết nối
   */
  isSocketConnected() {
    return this.socket && this.isConnected;
  }
}

// Tạo instance global
const socketManager = new SocketManager();

/**
 * Khởi tạo WebSocket connection
 */
function initWebSocket() {
  const socket = socketManager.init();
  
  // Lưu reference cho backward compatibility
  window.socket = socketManager.socket;
  
  return socket;
}

/**
 * Cleanup payment state
 */
function cleanupPaymentState(orderCode, showError = false) {
  localStorage.removeItem('payment_in_progress');
  localStorage.removeItem('current_order_code');
  
  if (socketManager.currentOrder === orderCode) {
    socketManager.leaveOrder(orderCode);
  }
}

// Khai báo global types để tránh TypeScript errors
if (typeof window !== 'undefined') {
  window.socketManager = socketManager;
  window.initWebSocket = initWebSocket;
  window.cleanupPaymentState = cleanupPaymentState;
}

class PricingCalculator {
    constructor() {
        this.basePrices = {
            baseWebsite: 20000,      // Giá mặc định website: 20k
            musicDropdown: 15000,    // Đổi nhạc từ dropdown: 15k
            musicFileUpload: 20000,   // Chọn file âm thanh: 20k
            galleryPhotos: 15000,     // Chọn ảnh (Gallery): 15k
            saveForever: 20000       // Lưu QR vĩnh viễn +20k
        };

        this.defaultSettings = {
            music: './music/nhacnenfree.mp3',
            isSave: false
        };
        this.selectedVoucher = null;
        this.vouchers = [];
        this.createPricingUI();
        this.initializeVoucherSystem(); // ✅ Thêm dòng này
        this.updatePricing();
    }

    createPricingUI() {
        // Tạo container cho pricing
        const pricingContainer = document.createElement('div');
        pricingContainer.id = 'pricingContainer';
        pricingContainer.style.cssText = `
            position: fixed;
            bottom: 20px;
            left: 20px;
            background: linear-gradient(135deg,rgb(8, 26, 28),rgb(26, 73, 74));
            color: white;
            padding: 15px 20px;
            border-radius: 15px;
            box-shadow: 0 8px 32px rgba(61, 193, 213, 0.3);
            z-index: 10000;
            font-family: Arial, sans-serif;
            font-size: 14px;
            max-width: 300px;
            backdrop-filter: blur(10px);
            border: 1px solid rgba(255, 255, 255, 0.2);
            transition: all 0.3s ease;
        `;

        pricingContainer.innerHTML = `
    <div class = "pricing-header" style="display: flex; align-items: center; margin-bottom: 10px;">
        <span style="font-size: 18px; margin-right: 8px;">💰</span>
        <strong style="font-size: 16px;">${t('pricingTitle')}</strong>
    </div>
    <div id="pricingDetails"></div>
    <!-- Voucher Section -->
    <div id="voucherSection" style="
        border-top: 1px solid rgba(255,255,255,0.3);
        margin-top: 10px;
        padding-top: 10px;
        display: none;
    ">
        <div style="display: flex; align-items: center; margin-bottom: 8px;">
            <span style="font-size: 14px; margin-right: 8px;">🎫</span>
            <strong style="font-size: 14px;">${t('voucher')}</strong>
        </div>
        <div id="voucherList" style="
            max-height: 120px;
            overflow-y: auto;
            margin-bottom: 8px;
            font-size: 12px;
        "></div>
        <div id="voucherResult" style="
            padding: 6px 8px;
            background: rgba(255,255,255,0.1);
            border-radius: 4px;
            font-size: 12px;
            color: #4caf50;
            display: none;
        "></div>
    </div>
    <div style="margin: 10px 0;" class = "pricing-tip">
        <label for="tipAmount" style="font-size: 14px; color: #fff;">${t('tip')}</label>
        <input id="tipAmount" type="number" min="0" value="0" style="
            width: 80px;
            margin-left: 10px;
            padding: 4px 8px;
            border-radius: 4px;
            border: 1px solid #ccc;
            font-size: 14px;
        ">
    </div>
    <!-- Payment Method Section -->
    <div id="paymentMethodSection" style="
        border-top: 1px solid rgba(255,255,255,0.3);
        margin-top: 10px;
        padding-top: 10px;
        display: none;
    ">
        <div style="display: flex; align-items: center; margin-bottom: 8px;">
            <span style="font-size: 14px; margin-right: 8px;">💳</span>
            <strong style="font-size: 14px;">${t('paymentMethod')}</strong>
        </div>
        <div style="display: flex; flex-direction: column; gap: 10px;">
            <!-- PayOS Option -->
            <div class="payment-method-container" data-method="PAYOS" style="
                border: 2px solid rgba(255,255,255,0.3);
                border-radius: 8px;
                padding: 8px;
                cursor: pointer;
                transition: all 0.3s ease;
                background: rgba(255,255,255,0.05);
            ">
                <label style="display: flex; align-items: center; cursor: pointer; font-size: 13px; margin: 0;">
                    <input type="radio" name="paymentMethod" value="PAYOS" checked style="
                        margin-right: 10px;
                        transform: scale(1.2);
                    ">
                    <div style="flex: 1;">
                        <div style="display: flex; align-items: center; margin-bottom: 2px;">
                            <span style="margin-right: 8px; font-size: 16px;">🏦</span>
                            <strong style="font-size: 13px;">${t('bankPayment')}</strong>
                        </div>
                        <div style="
                            font-size: 11px;
                            color: rgba(255,255,255,0.7);
                            font-style: italic;
                        ">${t('bankPaymentDesc')}</div>
                    </div>
                </label>
            </div>
            
            <!-- PayPal Option -->
            <div class="payment-method-container" data-method="PAYPAL" style="
                border: 2px solid rgba(255,255,255,0.3);
                border-radius: 8px;
                padding: 8px;
                cursor: pointer;
                transition: all 0.3s ease;
                background: rgba(255,255,255,0.05);
            ">
            </div>
        </div>
    </div>
    <div style="border-top: 1px solid rgba(255,255,255,0.3); margin-top: 10px; padding-top: 10px;">
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 15px;">
            <strong style="font-size: 16px;">${t('total')}</strong>
            <strong id="totalPrice" style="font-size: 18px; color: #ffeb3b;">0đ</strong>
        </div>
        <button id="actionButton" style="
            width: 100%;
            padding: 12px 16px;
            border: none;
            border-radius: 8px;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.3s ease;
            text-transform: uppercase;
            letter-spacing: 0.5px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
        ">${t('createWebsite')}</button>
    </div>
    <button id="togglePricing" style="
        position: absolute;
        top: 5px;
        right: 5px;
        background: none;
        border: none;
        color: red;
        font-size: 18px;
        cursor: pointer;
        padding: 5px;
        border-radius: 3px;
        opacity: 0.7;
    ">−</button>
`;

        document.body.appendChild(pricingContainer);

        // Toggle functionality
        const toggleBtn = document.getElementById('togglePricing');
        const pricingDetails = document.getElementById('pricingDetails');
        const voucherSection = document.getElementById('voucherSection');
        const paymentMethodSection = document.getElementById('paymentMethodSection');
        let isCollapsed = false;

        const tipInput = document.getElementById('tipAmount');
        if (tipInput) {
            tipInput.addEventListener('input', () => {
                // Lưu tip vào settings (global hoặc window.settings)
                if (!window.settings) window.settings = {};
                window.settings.tip = parseInt(tipInput.value) || 0;
                this.updatePricing();
            });
        }

        toggleBtn.addEventListener('click', () => {
            isCollapsed = !isCollapsed;
            if (isCollapsed) {
                pricingDetails.style.display = 'none';
                voucherSection.style.display = 'none';
                paymentMethodSection.style.display = 'none';
                pricingContainer.style.padding = '10px 20px';
                toggleBtn.textContent = '+';
            } else {
                pricingDetails.style.display = 'block';
                // Chỉ hiển thị voucher section nếu người dùng đã đăng nhập
                if (localStorage.getItem('user_uid')) {
                    voucherSection.style.display = 'block';
                }
                // Hiển thị payment method section nếu có giá tiền
                if (this.currentTotal > 0) {
                    paymentMethodSection.style.display = 'block';
                }
                pricingContainer.style.padding = '15px 20px';
                toggleBtn.textContent = '−';
            }
        });

        // Action button functionality
        const actionButton = document.getElementById('actionButton');
        actionButton.addEventListener('click', () => {
            this.handleActionButton();
        });

        // Payment method selection functionality
        setTimeout(() => {
            this.setupPaymentMethodSelection();
        }, 100);

        // Responsive design
        const mediaQuery = window.matchMedia("(max-height: 500px) and (orientation: landscape)");
        const adjustForLandscape = (e) => {
            if (e.matches) {
                pricingContainer.style.cssText += `
                    bottom: 10px;
                    left: 10px;
                    padding: 8px 12px;
                    font-size: 12px;
                    max-width: 200px;
                `;
            } else {
                pricingContainer.style.cssText = pricingContainer.style.cssText.replace(
                    /bottom: 10px;|left: 10px;|padding: 8px 12px;|font-size: 12px;|max-width: 200px;/g,
                    ''
                );
            }
        };

        mediaQuery.addListener(adjustForLandscape);
        adjustForLandscape(mediaQuery);
    }

    // ✅ Initialize voucher system
    initializeVoucherSystem() {

        // Kiểm tra đăng nhập khi khởi tạo
        const savedUID = localStorage.getItem('user_uid');
        if (savedUID) {
            const voucherSection = document.getElementById('voucherSection');
            if (voucherSection) {
                voucherSection.style.display = 'block';
            }
            this.loadUserVouchers();
        } else {
        }

        // Listen for voucher changes
        const voucherList = document.getElementById('voucherList');
        if (voucherList) {
            voucherList.addEventListener('change', (e) => {
                if (e.target.name === 'voucher') {
                    this.handleVoucherChange(e);
                }
            });
        }
    }

    // Setup payment method selection with hover effects    
    setupPaymentMethodSelection() {
        const paymentMethodContainers = document.querySelectorAll('.payment-method-container');
        const paymentMethodRadios = document.querySelectorAll('input[name="paymentMethod"]');
        let updateTimeout = null;

        // Function to update visual state of all containers
        const updateVisualState = () => {
            paymentMethodContainers.forEach((container, index) => {
                const radio = paymentMethodRadios[index];
                if (radio.checked) {
                    container.style.border = '2px solid #4caf50';
                    container.style.background = 'rgba(76, 175, 80, 0.1)';
                    container.style.transform = 'translateY(0)';
                } else {
                    container.style.border = '2px solid rgba(255,255,255,0.3)';
                    container.style.background = 'rgba(255,255,255,0.05)';
                    container.style.transform = 'translateY(0)';
                }
            });
        };

        // Function to update pricing with debouncing
        const updatePricingWithDebounce = () => {
            // Clear existing timeout
            if (updateTimeout) {
                clearTimeout(updateTimeout);
            }
            
            // Set new timeout to update pricing after 100ms delay
            updateTimeout = setTimeout(() => {
                this.updatePricing();
            }, 100);
        };

        // Add click event listeners to containers
        paymentMethodContainers.forEach((container, index) => {
            const radio = paymentMethodRadios[index];
            
            // Click handler for container
            container.addEventListener('click', (e) => {
                // Prevent double-triggering if clicking on radio or label
                if (e.target.type === 'radio' || e.target.tagName === 'LABEL') {
                    return;
                }
                
                // Set the radio as checked
                radio.checked = true;
                
                // Update visual state and pricing
                updateVisualState();
                updatePricingWithDebounce();
            });

            // Hover effects
            container.addEventListener('mouseenter', () => {
                if (!radio.checked) {
                    container.style.border = '2px solid rgba(255,255,255,0.5)';
                    container.style.background = 'rgba(255,255,255,0.1)';
                    container.style.transform = 'translateY(-1px)';
                }
            });

            container.addEventListener('mouseleave', () => {
                if (!radio.checked) {
                    container.style.border = '2px solid rgba(255,255,255,0.3)';
                    container.style.background = 'rgba(255,255,255,0.05)';
                    container.style.transform = 'translateY(0)';
                }
            });

            // Radio change event
            radio.addEventListener('change', () => {
                updateVisualState();
                updatePricingWithDebounce();
            });
        });

        // Set initial state
        updateVisualState();
    }

    // Load user vouchers
    async loadUserVouchers() {

        const voucherList = document.getElementById('voucherList');
        const voucherResult = document.getElementById('voucherResult');

        if (!voucherList) {
            console.error('🎫 [VOUCHER LOAD] voucherList element not found');
            return;
        }

        voucherList.innerHTML = 'Đang tải voucher...';
        if (voucherResult) voucherResult.style.display = 'none';
        this.selectedVoucher = null;
        this.vouchers = [];

        const uid = localStorage.getItem('user_uid');
        if (!uid) {
            voucherList.innerHTML = `<span style="color:#e53935;">${t('needLoginVoucher')}</span>`;
            return;
        }

        try {
            const res = await fetch(`https://dearlove-backend.onrender.com/api/vouchers/saved/${uid}`);
            const data = await res.json();


            if (!data.success) {
                console.error('🎫 [VOUCHER LOAD] API returned error:', data.message);
                voucherList.innerHTML = `<span style="color:#e53935;">${data.message}</span>`;
                return;
            }

            if (!data.data || !data.data.length) {
                voucherList.innerHTML = `<span style="color:#888;">${t('noVoucher')}</span>`;
                return;
            }

            this.vouchers = data.data;

            voucherList.innerHTML = this.vouchers.map((v, idx) => `
    <div class="voucher-item" data-idx="${idx}" style="
        padding: 6px 8px;
        margin: 4px 0;
        border: 1px solid rgba(255,255,255,0.3);
        border-radius: 4px;
        cursor: pointer;
        transition: all 0.3s ease;
    " onmouseover="this.style.background='rgba(255,255,255,0.1)'" onmouseout="this.style.background='transparent'">
        <input class="checkbox" type="checkbox" name="voucher" id="voucher_${idx}" style="margin-right: 8px;">
        <label for="voucher_${idx}" style="cursor: pointer; font-size: 11px;">
            <strong>${v.code}</strong> - ${t('voucherApplied', { code: v.code, discount: v.discountValue })}<br>
            <span style="color: #ccc;">HSD: ${new Date(v.expiredAt).toLocaleDateString()}</span>
        </label>
    </div>
`).join('');

            this.updatePricing();
        } catch (err) {
            console.error('🎫 [VOUCHER LOAD] Error loading vouchers:', err);
            voucherList.innerHTML = '<span style="color:#e53935;">Không thể tải voucher!</span>';
        }
    }

    // Handle voucher selection
    handleVoucherChange(e) {

        const voucherList = document.getElementById('voucherList');
        const voucherResult = document.getElementById('voucherResult');

        if (!voucherList || !this.vouchers) return;

        const checkboxes = voucherList.querySelectorAll('input[name="voucher"]');
        const idx = Array.from(checkboxes).findIndex(cb => cb === e.target);

        if (e.target.checked) {
            // Bỏ chọn tất cả, chỉ chọn cái vừa click
            checkboxes.forEach((cb, i) => cb.checked = i === idx);
            this.selectedVoucher = this.vouchers[idx];


            // Hiển thị thông tin voucher đã chọn
            if (voucherResult) {
                voucherResult.innerHTML = t('voucherApplied', { code: this.selectedVoucher.code, discount: this.selectedVoucher.discountValue });
                voucherResult.style.display = 'block';
            }
        } else {
            // Nếu click vào cái đang chọn thì hủy chọn hết
            this.selectedVoucher = null;
            if (voucherResult) {
                voucherResult.style.display = 'none';
            }
        }

        this.updatePricing();
    }



    // Clear vouchers
    clearVouchers() {
        this.selectedVoucher = null;
        this.vouchers = [];

        const voucherSection = document.getElementById('voucherSection');
        const voucherResult = document.getElementById('voucherResult');
        const voucherList = document.getElementById('voucherList');

        if (voucherSection) voucherSection.style.display = 'none';
        if (voucherResult) voucherResult.style.display = 'none';
        if (voucherList) voucherList.innerHTML = '';

        this.updatePricing();
    }

    calculatePrice(currentSettings) {
        const items = [];
        let total = 0;

        // 1. Giá mặc định website: 30k
        items.push({
            name: 'Website mặc định',
            price: this.basePrices.baseWebsite,
            icon: '🎁'
        });
        total += this.basePrices.baseWebsite;

        // 2. Kiểm tra nhạc nền
        const defaultMusic = './music/nhacnenfree.mp3';
        const isDefaultMusic = currentSettings.music === defaultMusic ||
                               currentSettings.music === './music/happy-birthday.mp3' ||
                               currentSettings.music === './music/happybirtday_uia.mp3' ||
                               currentSettings.music === './music/happybirthday.mp3' ||
                               currentSettings.music === './music/happybirthday_domixi.mp3';
        
        if (!isDefaultMusic) {
            // Kiểm tra xem có phải file upload (base64) không
            const isFileUpload = currentSettings.music && currentSettings.music.startsWith('data:');
            
            if (isFileUpload) {
                // Chọn file âm thanh: 20k
                items.push({
                    name: 'Chọn file âm thanh',
                    price: this.basePrices.musicFileUpload,
                    icon: '🎵'
                });
                total += this.basePrices.musicFileUpload;
            } else {
                // Đổi nhạc từ dropdown: 15k
                items.push({
                    name: 'Đổi nhạc nền',
                    price: this.basePrices.musicDropdown,
                    icon: '🎵'
                });
                total += this.basePrices.musicDropdown;
            }
        }

        // 3. Kiểm tra Gallery ảnh
        if (currentSettings.photos && Array.isArray(currentSettings.photos) && currentSettings.photos.length > 0) {
            items.push({
                name: 'Gallery ảnh',
                price: this.basePrices.galleryPhotos,
                icon: '🖼️'
            });
            total += this.basePrices.galleryPhotos;
        }

        // 4. Kiểm tra lưu QR vĩnh viễn
        if (currentSettings.isSave) {
            items.push({
                name: 'Lưu QR vĩnh viễn',
                price: this.basePrices.saveForever,
                icon: '🔒'
            });
            total += this.basePrices.saveForever;
        }

        // 5. Áp dụng voucher nếu có
        let discount = 0;
        let finalPrice = total;

        if (this.selectedVoucher && total > 0) {
            discount = Math.round(total * this.selectedVoucher.discountValue / 100);
            finalPrice = total - discount;

            items.push({
                name: `Voucher ${this.selectedVoucher.code} (-${this.selectedVoucher.discountValue}%)`,
                price: -discount,
                icon: '🎫'
            });
        }

        // 6. Tiền tip
        const tip = currentSettings.tip ? parseInt(currentSettings.tip) : 0;
        if (tip > 0) {
            items.push({
                name: 'Tip cho tác giả',
                price: tip,
                icon: '💸'
            });
            total += tip;
            finalPrice += tip;
        }

        return { items, total, discount, finalPrice };
    }

    formatPrice(price) {
        return new Intl.NumberFormat('vi-VN', {
            style: 'currency',
            currency: 'VND',
            minimumFractionDigits: 0
        }).format(price);
    }

    formatPriceUSD(price) {
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: 0
        }).format(price);
    }

    updatePricing(currentSettings = null) {
        // Sử dụng settings global nếu có, hoặc default settings
        const settingsToUse = currentSettings || window.settings || this.defaultSettings;

        // Cache DOM elements
        const pricingDetails = document.getElementById('pricingDetails');
        const totalPrice = document.getElementById('totalPrice');
        const actionButton = document.getElementById('actionButton');
        const tipInput = document.getElementById('tipAmount');
        const paymentMethodSection = document.getElementById('paymentMethodSection');

        if (!pricingDetails || !totalPrice || !actionButton) return;
        
        // Update tip if needed
        if (tipInput) {
            settingsToUse.tip = parseInt(tipInput.value) || 0;
        }
        
        // Lấy payment method hiện tại
        const selectedPaymentMethod = this.getSelectedPaymentMethod();
        
        // Cache pricing calculation
        const pricing = this.calculatePrice(settingsToUse);
        
        // Cập nhật chi tiết giá
        if (pricing.items.length === 0) {
            pricingDetails.innerHTML = `
        <div style="text-align: center; opacity: 0.8; font-style: italic;">
            ${t('defaultConfig')}
        </div>
    `;
        } else {
            pricingDetails.innerHTML = pricing.items.map(item => `
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; padding: 5px 0;">
            <span style="display: flex; align-items: center;">
                <span style="margin-right: 5px;">${item.icon}</span>
                <span>${t(item.name) || item.name}</span>
            </span>
            <span style="font-weight: bold; color: ${item.price < 0 ? '#4caf50' : '#ffeb3b'};">
                ${item.price < 0 ? '' : '+'}${this.formatPrice(item.price)}
            </span>
        </div>
    `).join('');
        }

        // Cập nhật tổng giá (sử dụng finalPrice nếu có voucher)
        const finalPrice = pricing.finalPrice !== undefined ? pricing.finalPrice : pricing.total;
        
        // Hiển thị giá tiền theo payment method
        const paypalNotice = document.getElementById('paypalNotice');
        
                        if (selectedPaymentMethod === 'PAYPAL' && finalPrice > 0) {
                    // PayPal: Tính tổng tiền bao gồm tip (base $5 + tip trực tiếp như USD)
                    const basePayPalAmount = 5; // Base amount for PayPal
                    const tipAmount = settingsToUse.tip ? parseInt(settingsToUse.tip) : 0;
                    const tipInUSD = tipAmount > 0 ? tipAmount : 0; // Tip trực tiếp như USD, không cần chuyển đổi
                    const totalPayPalAmount = basePayPalAmount + tipInUSD;
                    
                    totalPrice.textContent = this.formatPriceUSD(totalPayPalAmount);
            
            // Xóa thông báo PayPal nếu có (không cần nữa vì đã hiển thị trong totalPrice)
            if (paypalNotice) {
                paypalNotice.remove();
            }
        } else {
            // PayOS: Hiển thị giá VND
            totalPrice.textContent = this.formatPrice(finalPrice);
            
            // Xóa thông báo PayPal nếu có
            if (paypalNotice) {
                paypalNotice.remove();
            }
        }

        // Luôn hiển thị nút thanh toán (không còn free nữa - giá tối thiểu là 30k)
        totalPrice.style.color = '#ff9800'; // màu cam
        actionButton.textContent = t('payAndCreate');
        actionButton.style.cssText += `
        background: linear-gradient(135deg, #ff9800, #ffc107);
        color: white;
    `;
        
        // Luôn hiển thị section phương thức thanh toán
        if (paymentMethodSection) {
            paymentMethodSection.style.display = 'block';
            // Setup lại payment method selection khi section được hiển thị (chỉ khi cần)
            if (!this.paymentMethodSetup) {
                setTimeout(() => {
                    this.setupPaymentMethodSelection();
                    this.paymentMethodSetup = true;
                }, 50);
            }
        }

        // Lưu trữ giá hiện tại cho action button
        this.currentTotal = finalPrice;
        this.originalTotal = pricing.total;

    }

    // Lấy phương thức thanh toán được chọn
    getSelectedPaymentMethod() {
        const selectedMethod = document.querySelector('input[name="paymentMethod"]:checked');
        return selectedMethod ? selectedMethod.value : 'PAYOS'; // Mặc định là PAYOS
    }

    // Xử lý khi click nút action - Luôn tạo PAID
    async handleActionButton() {
        const actionButton = document.getElementById('actionButton');
        const originalText = actionButton.textContent;

        const userConfirmed = await this.ensureLetterContentConfirmed();
        if (!userConfirmed) {
            return;
        }

        // Disable button và hiển thị loading
        actionButton.disabled = true;
        actionButton.style.opacity = '0.7';

        try {

            // ✅ Kiểm tra đăng nhập trước
            const userUid = localStorage.getItem('user_uid') ;
            if (!userUid) {
                this.showNotification(t('needLogin'), 'error');
                return;
            }

            // ✅ Validate tổng tiền trước khi làm gì khác
            const selectedPaymentMethod = this.getSelectedPaymentMethod();
            if (this.currentTotal > 0 && this.currentTotal < 10000 && selectedPaymentMethod !== 'PAYPAL') {
                this.showNotification('❌ Số tiền thanh toán tối thiểu là 10.000 VNĐ!', 'error');
                return; // Không thực hiện tiếp
            }

            // ✅ Luôn xử lý thanh toán (không còn FREE nữa)
            actionButton.textContent = '⏳ Đang xử lý thanh toán...';
            await this.handlePaidCreation();
        } catch (error) {
            console.error('Error in handleActionButton:', error);
            this.showNotification('❌ Có lỗi xảy ra!', 'error');
        } finally {
            // Reset button
            actionButton.disabled = false;
            actionButton.textContent = originalText;
            actionButton.style.opacity = '1';
        }
    }

    needsLetterContentConfirmation(settings) {
        const fieldsToCheck = ['letterTitle', 'letterContent', 'letterSignature', 'envelopeText'];
        return fieldsToCheck.some((field) => {
            const value = settings?.[field];
            return !value || (typeof value === 'string' && value.trim() === '');
        });
    }

    ensureLetterContentConfirmed() {
        const currentSettings = this.getCurrentSettingsFromModal() || window.settings || this.defaultSettings;
        if (!this.needsLetterContentConfirmation(currentSettings)) {
            return Promise.resolve(true);
        }
        return this.showContentWarningModal();
    }

    showContentWarningModal() {
        return new Promise((resolve) => {
            const modal = document.getElementById('contentWarningModal');
            const cancelBtn = document.getElementById('contentWarningCancel');
            const continueBtn = document.getElementById('contentWarningContinue');

            if (!modal || !cancelBtn || !continueBtn) {
                resolve(true);
                return;
            }

            const cleanup = () => {
                modal.style.display = 'none';
                cancelBtn.removeEventListener('click', handleCancel);
                continueBtn.removeEventListener('click', handleContinue);
                modal.removeEventListener('click', handleOverlay);
            };

            const handleCancel = () => {
                cleanup();
                resolve(false);
            };

            const handleContinue = () => {
                cleanup();
                resolve(true);
            };

            const handleOverlay = (event) => {
                if (event.target === modal) {
                    cleanup();
                    resolve(false);
                }
            };

            cancelBtn.addEventListener('click', handleCancel);
            continueBtn.addEventListener('click', handleContinue);
            modal.addEventListener('click', handleOverlay);
            modal.style.display = 'flex';
        });
    }




    // ✅ Thêm hàm xử lý thanh toán
    async handlePaidCreation() {
        try {

            // Lấy settings
            let settingsToUse = this.getCurrentSettingsFromModal() || window.settings || this.defaultSettings;
            
            // Ưu tiên sử dụng trạng thái checkbox đã lưu
            if (window.lastIsSaveState !== undefined) {
                settingsToUse.isSave = window.lastIsSaveState;
            }

            // Tạo orderCode unique
            const orderCode = this.generateOrderCode();

            // Chuẩn bị settings hoàn chỉnh (upload audio nếu cần)
            const completeSettings = await this.prepareCompleteSettings(settingsToUse);

           

            // Tạo website - Luôn dùng status PAID
            const websiteResult = await window.birthdayAPI.createBirthdayWebsite(completeSettings, 'PAID');

            if (!websiteResult.success) {
                throw new Error(websiteResult.error || 'Không thể tạo website');
            }

            // Tạo sản phẩm với status PENDING
            const productData = this.createProductData(websiteResult.websiteId, orderCode, 'PENDING', this.originalTotal);
            const productResult = await this.createProduct(productData);

            // Xử lý voucher nếu có
            let finalPrice = this.originalTotal;
            if (this.selectedVoucher) {
                try {
                    await this.applyVoucher(orderCode);
                    finalPrice = this.currentTotal; // Giá sau khi áp dụng voucher
                } catch (error) {
                    console.error('Lỗi áp dụng voucher:', error);
                    this.showNotification('⚠️ Lỗi áp dụng voucher, tiếp tục thanh toán với giá gốc', 'warning');
                }
            }

            // Xử lý thanh toán - Luôn xử lý thanh toán (không còn trường hợp free)
            const paymentMethod = this.getSelectedPaymentMethod();
            await this.processPayment(orderCode, finalPrice, websiteResult.websiteId, paymentMethod);

        } catch (error) {
            console.error('❌ [PAID CATCH] Error in paid creation:', error);
            this.showNotification('❌ Lỗi thanh toán: ' + error.message, 'error');
        }
    }

    // Tạo orderCode unique
    generateOrderCode() {
        const firstDigit = Math.floor(1 + Math.random() * 9);
        const orderCode = firstDigit.toString() + Date.now().toString().slice(-8) + Math.floor(100 + Math.random() * 900);
        return orderCode;
    }

    // Chuẩn bị settings hoàn chỉnh
    async prepareCompleteSettings(settingsToUse) {
        // Upload audio base64 lên R2 nếu có
        let musicUrl = settingsToUse.music || './music/nhacnenfree.mp3';
        if (musicUrl && musicUrl.startsWith('data:')) {
            try {
                musicUrl = await window.birthdayAPI.uploadAudioToR2(musicUrl, 'audio');
                // Cập nhật lại settings với URL mới
                if (window.settings) {
                    window.settings.music = musicUrl;
                }
            } catch (error) {
                console.error('❌ Error uploading audio:', error);
                // Nếu upload thất bại, giữ nguyên base64 hoặc dùng default
                musicUrl = './music/nhacnenfree.mp3';
            }
        }
        
        // Upload ảnh base64 lên R2 nếu có
        let photosArray = null; // null = chưa xử lý, [] = đã xử lý và rỗng
        if (settingsToUse.photos !== undefined && Array.isArray(settingsToUse.photos)) {
            if (settingsToUse.photos.length > 0) {
                const uploadPromises = settingsToUse.photos.map(async (photo, index) => {
                    // Nếu là base64, upload lên R2
                    if (photo && photo.startsWith('data:image')) {
                        try {
                            const imageUrl = await window.birthdayAPI.uploadImageToR2(photo, 'deargiftpro');
                            return imageUrl;
                        } catch (error) {
                            console.error(`❌ Error uploading photo ${index + 1}:`, error);
                            // Nếu upload thất bại, giữ nguyên base64 hoặc bỏ qua
                            return photo; // Giữ nguyên base64 nếu upload thất bại
                        }
                    } else {
                        // Nếu đã là URL, giữ nguyên
                        return photo;
                    }
                });
                photosArray = await Promise.all(uploadPromises);
            } else {
                // Mảng rỗng - không cần upload
                photosArray = [];
            }
        }
    
        const completeSettings = {
            music: musicUrl || './music/nhacnenfree.mp3',
            countdown: settingsToUse.countdown || 3,
            matrixText: settingsToUse.matrixText || 'HAPPY',
            matrixColor1: settingsToUse.matrixColor1 || '#ff69b4',
            matrixColor2: settingsToUse.matrixColor2 || '#ff1493',
            sequence: settingsToUse.sequence || 'CHÚC MỪNG\nNĂM MỚI|2026|AN LÀNH|MAY MẮN|HẠNH PHÚC|::>>',
            sequenceColor: settingsToUse.sequenceColor || '#ff69b4',
            isSave: settingsToUse.isSave !== undefined ? settingsToUse.isSave : false,
            letterTitle: settingsToUse.letterTitle || 'Thầy cô thân mến!',
            letterContent: settingsToUse.letterContent || 'Cảm ơn thầy cô vì đã luôn là ngọn hải đăng soi sáng, dẫn đường và truyền cảm hứng cho em luôn nỗ lực trong học tập cũng như cuộc sống hàng ngày.\n\nNhân dịp 20/11 chúng em cũng không biết nói gì hơn ngoài lời cảm ơn sâu sắc đến thầy cô',
            letterSignature: settingsToUse.letterSignature || 'cảm ơn thầy cô ❤️',
            envelopeText: settingsToUse.envelopeText || 'CHÚC MỪNG\nNĂM MỚI|2026|AN LÀNH|MAY MẮN|HẠNH PHÚC|::>>',
            photos: (() => {
                // Nếu đã upload và có photosArray (có thể rỗng), dùng nó
                if (photosArray !== null) {
                    return photosArray;
                }
                // Nếu không có photos nhưng có photo1, photo2, photo3 (backward compatibility)
                if (settingsToUse.photo1 || settingsToUse.photo2 || settingsToUse.photo3) {
                    const fallbackPhotos = [
                        settingsToUse.photo1 || './image/z6742427403891_49b13d2c6cf180587fee8dc730dfbae1.jpg',
                        settingsToUse.photo2 || './image/z6742427412545_e15564300676cfbf93577dbb6e1af325.jpg',
                        settingsToUse.photo3 || './image/z6742427413500_c6b43c78164186055dd04aaf9c46442d.jpg'
                    ].filter(p => p);
                    return fallbackPhotos;
                }
                // Nếu không có gì, dùng ảnh mặc định
                const defaultPhotos = [
                    './image/z6742427403891_49b13d2c6cf180587fee8dc730dfbae1.jpg',
                    './image/z6742427412545_e15564300676cfbf93577dbb6e1af325.jpg',
                    './image/z6742427413500_c6b43c78164186055dd04aaf9c46442d.jpg'
                ];
                return defaultPhotos;
            })(),
        };
        
        return completeSettings;
    }


    // Tạo dữ liệu sản phẩm
    createProductData(websiteId, orderCode, status, price) {
        const userUid = localStorage.getItem('user_uid');
        const productLink = window.location.origin + window.location.pathname + '?websiteId=' + websiteId;

        return {
            uid: userUid,
            orderCode: orderCode.toString(),
            name: "Deargiftpro Website",
            type: "Deargiftpro",
            price: price,
            images: "https://cdn.deargift.online/uploads/Screenshot%202025-07-08%20123133.png",
            linkproduct: productLink,
            configId: websiteId,
            status: status,
            createdAt: new Date()
        };
    }

    // Tạo sản phẩm
    async createProduct(productData) {
        try {
            const res = await fetch('https://dearlove-backend.onrender.com/api/products', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(productData)
            });

            const data = await res.json();
            if (data.success) {
                return data.data;
            } else {
                throw new Error(data.message || 'Lỗi khi tạo sản phẩm');
            }
        } catch (error) {
            throw new Error('Lỗi khi tạo sản phẩm: ' + error.message);
        }
    }

    // Áp dụng voucher
    async applyVoucher(orderCode) {
        try {
            const userUid = localStorage.getItem('user_uid');
            const voucherRes = await fetch('https://dearlove-backend.onrender.com/api/vouchers/apply', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    uid: userUid,
                    code: this.selectedVoucher.code,
                    orderCode: orderCode.toString()
                })
            });

            const voucherData = await voucherRes.json();
            if (!voucherData.success) {
                throw new Error(voucherData.message || 'Áp dụng voucher thất bại!');
            }

            this.showNotification('✅ Áp dụng voucher thành công!', 'success');
            return voucherData;
        } catch (error) {
            console.error('❌ [VOUCHER] Error applying voucher:', error);
            throw error;
        }
    }

    // Xử lý thanh toán
    async processPayment(orderCode, amount, websiteId, paymentMethod = 'PAYOS') {
        try {

            const userUid = localStorage.getItem('user_uid');
            const customerEmail = localStorage.getItem('user_email') || '';

            // Tính toán amount cho PayPal bao gồm tip
                            let finalAmount = amount;
                if (paymentMethod === 'PAYPAL') {
                    const basePayPalAmount = 5; // Base amount for PayPal
                    const tipInput = document.getElementById('tipAmount');
                    const tipAmount = tipInput ? (parseInt(tipInput.value) || 0) : 0;
                    const tipInUSD = tipAmount > 0 ? tipAmount : 0; // Tip trực tiếp như USD, không cần chuyển đổi
                    finalAmount = basePayPalAmount + tipInUSD;
                }

            const paymentData = {
                amount: finalAmount,
                description: "Deargiftpro Website",
                orderCode: Number(orderCode),
                uid: userUid,
                customerEmail: customerEmail,
                paymentMethod: paymentMethod // Thêm phương thức thanh toán
            };
            // Lưu orderCode vào localStorage để WebSocket có thể sử dụng
            localStorage.setItem('current_order_code', orderCode);

            const paymentMethodText = paymentMethod === 'PAYPAL' ? 'PAYPAL' : 'PAYOS';
            this.showNotification(`🔄 Đang chuyển đến trang thanh toán ${paymentMethodText}...`, 'info');

            const paymentRes = await fetch('https://dearlove-backend.onrender.com/api/payment/create', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(paymentData)
            });

            const paymentResult = await paymentRes.json();
            
            // Xử lý đơn cũ - cập nhật orderCode nếu backend trả về đơn cũ
            if (paymentResult.data?.isExistingOrder && paymentResult.data?.orderCode) {
                const oldOrderCode = paymentResult.data.orderCode;
                
                // Cập nhật orderCode trong localStorage
                localStorage.setItem('current_order_code', oldOrderCode);
                
                // Cập nhật orderCode để sử dụng cho WebSocket
                orderCode = oldOrderCode;
            }
            
            // Xử lý response theo paymentMethod
            let checkoutUrl = '';
            if (paymentMethod === 'PAYPAL') {
                // PayPal trả về data.checkoutUrl
                checkoutUrl = paymentResult.data?.checkoutUrl;
            } else {
                // PayOS trả về checkoutUrl trực tiếp
                checkoutUrl = paymentResult.data?.checkoutUrl || paymentResult.checkoutUrl;
            }
            
            if (!checkoutUrl) {
                throw new Error('Không nhận được URL thanh toán');
            }

        } catch (error) {
            throw new Error('Lỗi xử lý thanh toán: ' + error.message);
        }
    }

    showPaymentModal(checkoutUrl, websiteId, amount) {
        let paymentModal = document.getElementById('paymentModal');
        if (!paymentModal) {
            paymentModal = document.createElement('div');
            paymentModal.id = 'paymentModal';
            paymentModal.style.cssText = `
            display: none;
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            background: rgba(0,0,0,0.5);
            z-index: 1000;
        `;

            paymentModal.innerHTML = `
            <div style="position:relative; margin: 5% auto; width: 90%; max-width: 800px; background:white; padding:20px; border-radius:10px;">
                <button id="paymentModalClose" style="position:absolute;top:10px;right:10px;">✖</button>
                <iframe id="paymentIframe" style="width:100%; height:600px; border:none;"></iframe>
            </div>
        `;

            document.body.appendChild(paymentModal);
        }

        // Đảm bảo nút đóng và iframe luôn tồn tại
        const closeBtn = paymentModal.querySelector('#paymentModalClose');
        const iframe = paymentModal.querySelector('#paymentIframe');
        if (iframe) iframe.src = checkoutUrl;
        paymentModal.style.display = 'block';

        if (closeBtn) {
            closeBtn.onclick = () => {
                paymentModal.style.display = 'none';
            };
        }

        // Khởi tạo WebSocket nếu chưa có
        if (!window.socketManager || !window.socketManager.isSocketConnected()) {
            window.initWebSocket();
        }

        // Lấy orderCode từ localStorage hoặc tạo mới
        const orderCode = localStorage.getItem('current_order_code') || this.generateOrderCode();
        
        // Set flag đang trong quá trình thanh toán
        localStorage.setItem('payment_in_progress', 'true');
        localStorage.setItem('current_order_code', orderCode);

        // Lắng nghe kết quả thanh toán
        return new Promise((resolve, reject) => {
            let paymentResolved = false;
            
            // Hàm xử lý thanh toán thành công (tránh xử lý nhiều lần)
            const handlePaymentSuccess = () => {
                if (paymentResolved) return; // Tránh xử lý nhiều lần
                paymentResolved = true;
                
                // Cleanup
                window.cleanupPaymentState(orderCode, false);
                
                // Đóng modal ngay lập tức
                if (paymentModal) {
                    paymentModal.style.display = 'none';
                }
                
                // Hiển thị kết quả thành công
                this.showSuccessResult(websiteId, amount);
                this.finishCreation();
                
                resolve();
            };
            
            // Hàm xử lý thanh toán thất bại
            const handlePaymentFailure = (message) => {
                if (paymentResolved) return;
                paymentResolved = true;
                
                // Cleanup
                window.cleanupPaymentState(orderCode, false);
                
                // Đóng modal
                if (paymentModal) {
                    paymentModal.style.display = 'none';
                }
                
                // Hiển thị thông báo lỗi
                this.showNotification('❌ ' + (message || 'Thanh toán thất bại. Vui lòng thử lại.'), 'error');
                
                reject(new Error(message || 'Thanh toán thất bại!'));
            };
            
            // 1. Lắng nghe postMessage từ iframe (giống như create.js)
            // PayOS có thể gửi message qua postMessage khi thanh toán thành công
            const messageHandler = async (event) => {
                if (paymentResolved) {
                    window.removeEventListener('message', messageHandler);
                    return;
                }
                
                // Kiểm tra message từ PayOS (giống logic trong create.js)
                if (event.data?.type === 'paymentSuccess') {
                    console.log('✅ [POSTMESSAGE] Payment success received via postMessage');
                    handlePaymentSuccess();
                    window.removeEventListener('message', messageHandler);
                }
            };
            
            window.addEventListener('message', messageHandler);
            
            // 2. Lắng nghe WebSocket event cho PAYOS
            const setupWebSocketListener = () => {
                if (!window.socketManager) {
                    // Đợi thêm 1 giây nếu WebSocket chưa sẵn sàng
                    setTimeout(() => {
                        if (window.socketManager && window.socketManager.isSocketConnected()) {
                            setupWebSocketListener();
                        }
                    }, 1000);
                    return;
                }
                
                // Đợi WebSocket kết nối
                if (!window.socketManager.isSocketConnected()) {
                    // Đăng ký listener cho sự kiện connect
                    const connectHandler = () => {
                        window.socketManager.off('connect', connectHandler);
                        setupWebSocketListener();
                    };
                    window.socketManager.on('connect', connectHandler);
                    return;
                }
                
                // Join order room
                if (!window.socketManager.joinOrder(orderCode)) {
                    console.error('❌ Không thể join order room:', orderCode);
                }
                
                // Đăng ký listener cho payment status update
                const paymentStatusHandler = (data) => {
                    if (paymentResolved) {
                        window.socketManager.off('payment_status_update', paymentStatusHandler);
                        return;
                    }
                    
                    if (String(data.orderCode) === String(orderCode)) {
                        console.log('🔔 [WEBSOCKET] Payment status received:', data);
                        
                        if (data.status === 'PAID') {
                            console.log('✅ [WEBSOCKET] Payment PAID detected');
                            handlePaymentSuccess();
                            window.socketManager.off('payment_status_update', paymentStatusHandler);
                        } else if (data.status === 'CANCELLED') {
                            console.log('⚠️ [WEBSOCKET] Payment CANCELLED detected');
                            handlePaymentFailure('Thanh toán đã bị hủy');
                            window.socketManager.off('payment_status_update', paymentStatusHandler);
                        } else if (data.status === 'failed' || data.status === 'FAILED') {
                            console.log('❌ [WEBSOCKET] Payment failed detected');
                            handlePaymentFailure(data.message || 'Thanh toán thất bại');
                            window.socketManager.off('payment_status_update', paymentStatusHandler);
                        }
                    }
                };
                
                window.socketManager.on('payment_status_update', paymentStatusHandler);
            };
            
            // Khởi tạo WebSocket listener
            setupWebSocketListener();
            
            // Cleanup khi promise resolve hoặc reject
            const cleanup = () => {
                window.removeEventListener('message', messageHandler);
            };
            
            // Fallback: Timeout sau 5 phút (giống như create.js không có timeout, nhưng để an toàn)
            setTimeout(() => {
                if (!paymentResolved) {
                    cleanup();
                    handlePaymentFailure('Timeout - Không thể xác định trạng thái thanh toán!');
                }
            }, 300000); // 5 phút
        });
    }

    showSuccessResult(websiteId, price) {
        const shareableURL = window.birthdayAPI.createShareableURL(websiteId);
        
        // Lấy payment method để hiển thị đúng đơn vị tiền tệ
        const selectedPaymentMethod = this.getSelectedPaymentMethod();
        let priceText;
        
        if (price > 0) {
                                if (selectedPaymentMethod === 'PAYPAL') {
                        // PayPal: Tính tổng tiền bao gồm tip (base $5 + tip trực tiếp như USD)
                        const basePayPalAmount = 5; // Base amount for PayPal
                        const tipInput = document.getElementById('tipAmount');
                        const tipAmount = tipInput ? (parseInt(tipInput.value) || 0) : 0;
                        const tipInUSD = tipAmount > 0 ? tipAmount : 0; // Tip trực tiếp như USD, không cần chuyển đổi
                        const totalPayPalAmount = basePayPalAmount + tipInUSD;
                        priceText = `<span style="color:#6c63ff;font-weight:bold;">${this.formatPriceUSD(totalPayPalAmount)}</span>`;
                    } else {
                // PayOS: Hiển thị giá VND
                priceText = `<span style="color:#6c63ff;font-weight:bold;">${price.toLocaleString()} VNĐ</span>`;
            }
        } else {
            priceText = `<span style="color:#4caf50;font-weight:bold;">${t('free')}</span>`;
        }

        // Hiển thị thông báo thành công
        this.showNotification('🎉 Tạo website thành công!', 'success');

        // Hiển thị section chia sẻ
        this.showShareSection(websiteId);

        // Tạo notification với thông tin chi tiết
        const successNotification = document.createElement('div');
        successNotification.className = 'success-notification-popup';
        successNotification.style.cssText = `
        position: fixed;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        background: white;
        padding: 20px;
        border-radius: 10px;
        box-shadow: 0 4px 20px rgba(0,0,0,0.3);
        z-index: 10006;
        max-width: 400px;
        text-align: center;
    `;

        successNotification.innerHTML = `
    <h3 style="color: #4caf50; margin-bottom: 15px;">${t('createSuccess')}</h3>
    <div style="margin-bottom: 15px;">
        <strong>${t('price')}</strong> ${priceText}
    </div>
    <div style="margin-bottom: 15px;">
        <strong>${t('shareLink')}</strong>
        <div style="
            background: #f5f5f5;
            padding: 10px;
            border-radius: 5px;
            word-break: break-all;
            font-size: 12px;
            margin-top: 5px;
        ">${shareableURL}</div>
    </div>
    <div style="display: flex; gap: 10px; justify-content: center;">
        <button id="copySuccessLinkBtn" style="
            background: #2196f3;
            color: white;
            border: none;
            padding: 8px 16px;
            border-radius: 5px;
            cursor: pointer;
        ">${t('copyLink')}</button>
        <button id="openSuccessLinkBtn" style="
            background: #4caf50;
            color: white;
            border: none;
            padding: 8px 16px;
            border-radius: 5px;
            cursor: pointer;
        ">${t('viewWebsite')}</button>
          <button id="heartQrBtn" style="
        background: #ff4081;
        color: #fff;
       padding: 8px 16px;
            border-radius: 5px;
            cursor: pointer;
    ">${t('heartQr')}</button>
        <button id="closeSuccessNotificationBtn" style="
            background: #f44336;
            color: white;
            border: none;
            padding: 8px 16px;
            border-radius: 5px;
            cursor: pointer;
        ">${t('close')}</button>
       
    </div>
    <div style="margin-top: 22px; padding: 14px 10px 8px 10px; background: linear-gradient(90deg,#f9fafc,#f3e7fa 70%); border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.06);">
        <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 6px;">
            <img src="https://cdn-icons-png.flaticon.com/512/3046/3046125.png" alt="TikTok" style="width:28px;height:28px;">
            <span style="font-size: 15px; color: #222; font-weight: 500;">
                ${t('thanks')}
            </span>
        </div>
        <a href="https://www.tiktok.com/@iamtritoan?is_from_webapp=1&sender_device=pc" target="_blank" style="
            display: inline-block;
            margin-top: 4px;
            background: linear-gradient(90deg,#ff0050,#00f2ea 80%);
            color: #fff;
            font-weight: bold;
            padding: 8px 18px;
            border-radius: 30px;
            text-decoration: none;
            font-size: 16px;
            box-shadow: 0 2px 8px rgba(0,0,0,0.08);
            transition: background 0.2s;
        " onmouseover="this.style.background='#00f2ea'" onmouseout="this.style.background='linear-gradient(90deg,#ff0050,#00f2ea 80%)'">
            ${t('tiktokBtn')}
        </a>
    </div>
   
`;
        // ...existing code...

        // Sau khi gán innerHTML, thêm sự kiện cho nút QR
        const heartQrBtn = successNotification.querySelector('#heartQrBtn');
        if (heartQrBtn) {
            heartQrBtn.onclick = () => {
                navigator.clipboard.writeText(shareableURL).then(() => {
                    this.showNotification(t('heartQrCopy'), 'success');
                    window.open('https://deargift.online/heartqr.html', '_blank');
                }).catch(() => {
                    window.open('https://deargift.online/heartqr.html', '_blank');
                });
            };
        }

        document.body.appendChild(successNotification);

        // Gán sự kiện cho các nút
        const copyBtn = successNotification.querySelector('#copySuccessLinkBtn');
        const openBtn = successNotification.querySelector('#openSuccessLinkBtn');
        const closeBtn = successNotification.querySelector('#closeSuccessNotificationBtn');
        if (copyBtn) {
            copyBtn.onclick = () => {
                navigator.clipboard.writeText(shareableURL).then(() => {
                    this.showNotification(t('copySuccess'), 'success');
                });
            };
        }
        if (openBtn) {
            openBtn.onclick = () => {
                window.open(shareableURL, '_blank');
            };
        }
        if (closeBtn) {
            closeBtn.onclick = () => {
                if (successNotification.parentNode) {
                    successNotification.parentNode.removeChild(successNotification);
                }
            };
        }
    }

    // Hoàn thành quá trình tạo
    finishCreation() {
        // Đóng modal settings
        const settingsModal = document.getElementById('settingsModal');
        if (settingsModal) {
            settingsModal.style.display = 'none';
        }

        // Bắt đầu website
        if (typeof startWebsite === 'function') {
            startWebsite();
        }
    }


    getCurrentSettingsFromModal() {
        // Kiểm tra xem modal có đang mở không
        const settingsModal = document.getElementById('settingsModal');
        if (!settingsModal || settingsModal.style.display === 'none') {
            // Ngay cả khi modal đã đóng, vẫn lấy giá trị từ form nếu có thể
        }


        try {
            // Lấy settings từ modal form (ngay cả khi modal đã đóng)
            const isSaveElement = document.getElementById('isSave');
            const isSaveValue = isSaveElement?.checked || window.lastIsSaveState || false;
            
            // Lấy music (ưu tiên audioDataInput nếu có base64)
            let musicValue = document.getElementById('backgroundMusic')?.value || './music/nhacnenfree.mp3';
            const audioDataInput = document.getElementById('audioDataInput');
            if (audioDataInput && audioDataInput.value && audioDataInput.value.startsWith('data:')) {
                musicValue = audioDataInput.value;
            }
            
            // Lấy photos từ hidden inputs
            const photoGallerySettings = document.getElementById('photoGallerySettings');
            const photosArray = [];
            if (photoGallerySettings) {
                const photoDataInputs = photoGallerySettings.querySelectorAll('.photo-data-input');
                photoDataInputs.forEach(input => {
                    if (input.value) {
                        photosArray.push(input.value);
                    }
                });
            }
            
            const modalSettings = {
                music: musicValue,
                countdown: parseInt(document.getElementById('countdownTime')?.value) || 3,
                matrixText: document.getElementById('matrixText')?.value || 'HAPPY',
                matrixColor1: document.getElementById('matrixColor1')?.value || '#ffb6c1',
                matrixColor2: document.getElementById('matrixColor2')?.value || '#ffc0cb',
                sequence: document.getElementById('sequenceText')?.value || 'CHÚC MỪNG\nNĂM MỚI|2026|AN LÀNH|MAY MẮN|HẠNH PHÚC|::>>',
                sequenceColor: document.getElementById('sequenceColor')?.value || '#d39b9b',
                isSave: isSaveValue,
                // ✅ Thêm các trường lá thư và envelope
                letterTitle: document.getElementById('letterTitle')?.value || '',
                letterContent: document.getElementById('letterContent')?.value || '',
                letterSignature: document.getElementById('letterSignature')?.value || '',
                envelopeText: document.getElementById('envelopeText')?.value || '',
                photos: photosArray // Luôn trả về mảng (có thể rỗng), không dùng undefined
            };

           

            return modalSettings;
        } catch (error) {
            console.error('❌ [DEBUG] Error in getCurrentSettingsFromModal:', error);
            return null;
        }
    }

    // Hiển thị section chia sẻ
    showShareSection(websiteId) {
        const shareSection = document.getElementById('shareSection');
        const shareURL = document.getElementById('shareURL');

        if (shareSection && shareURL) {
            const shareableURL = window.birthdayAPI.createShareableURL(websiteId);
            shareURL.value = shareableURL;
            shareSection.style.display = 'block';

            // Hiển thị animation
            shareSection.style.animation = 'slideIn 0.3s ease';
        }
    }

    // Sao chép URL chia sẻ
    copyShareURL() {
        const shareURL = document.getElementById('shareURL');
        const copyButton = document.getElementById('copyButton');

        if (shareURL) {
            shareURL.select();
            shareURL.setSelectionRange(0, 99999); // For mobile devices

            try {
                navigator.clipboard.writeText(shareURL.value).then(() => {
                    copyButton.textContent = '✅ Đã sao chép!';
                    this.showNotification('📋 Đã sao chép link vào clipboard!', 'success');
                    setTimeout(() => {
                        copyButton.textContent = '📋 Sao chép link';
                    }, 2000);
                }).catch(() => {
                    // Fallback for older browsers
                    document.execCommand('copy');
                    copyButton.textContent = '✅ Đã sao chép!';
                    this.showNotification('📋 Đã sao chép link vào clipboard!', 'success');
                    setTimeout(() => {
                        copyButton.textContent = '📋 Sao chép link';
                    }, 2000);
                });
            } catch (err) {
                console.error('Copy failed:', err);
                this.showNotification('❌ Không thể sao chép link!', 'error');
            }
        }
    }

    // Hiển thị thông báo
    showNotification(message, type = 'info') {
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 15px 20px;
            border-radius: 8px;
            color: white;
            font-weight: 600;
            z-index: 9999990004;
            animation: slideIn 0.3s ease;
            max-width: 300px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
        `;

        switch (type) {
            case 'success':
                notification.style.background = 'linear-gradient(135deg, #4caf50, #66bb6a)';
                break;
            case 'error':
                notification.style.background = 'linear-gradient(135deg, #f44336, #e57373)';
                break;
            default:
                notification.style.background = 'linear-gradient(135deg, #2196f3, #64b5f6)';
        }

        notification.textContent = message;
        document.body.appendChild(notification);

        // Tự động xóa sau 3 giây
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 3000);
    }

    // Phương thức để cập nhật giá từ bên ngoài
    updateFromSettings(newSettings) {
        this.updatePricing(newSettings);
    }

    // Hiển thị progress notification
    showProgressNotification(message) {
        const notification = document.createElement('div');
        notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            padding: 15px 20px;
            border-radius: 8px;
            color: white;
            font-weight: 600;
            z-index: 10005;
            max-width: 300px;
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
            background: linear-gradient(135deg, #2196f3, #64b5f6);
            display: flex;
            align-items: center;
            gap: 10px;
        `;

        notification.innerHTML = `
            <div style="
                width: 20px;
                height: 20px;
                border: 2px solid rgba(255, 255, 255, 0.3);
                border-top: 2px solid white;
                border-radius: 50%;
                animation: spin 1s linear infinite;
            "></div>
            <span>${message}</span>
        `;

        document.body.appendChild(notification);
        return notification;
    }

    // Cập nhật progress notification
    updateProgressNotification(notification, message) {
        if (notification) {
            const span = notification.querySelector('span');
            if (span) {
                span.textContent = message;
            }
        }
    }

    // Xóa progress notification
    removeProgressNotification(notification) {
        if (notification && notification.parentNode) {
            notification.parentNode.removeChild(notification);
        }
    }
}

// Khởi tạo calculator sau khi DOM ready
let pricingCalculator;
// Khởi tạo nếu chưa có
// if (!window.pricingCalculator) window.initializePricingCalculator();
// window.birthdayAPI = window.birthdayAPI || {};
// window.birthdayAPI.createShareableURL = (id) => 'https://deargift.online/?websiteId=' + id;

// window.pricingCalculator.showSuccessResult('test123', 0);
// Hàm khởi tạo pricing calculator
function initializePricingCalculator() {
    if (!pricingCalculator) {
        pricingCalculator = new PricingCalculator();
        window.pricingCalculator = pricingCalculator;
    }
}

// Export cho việc sử dụng global
window.initializePricingCalculator = initializePricingCalculator;

// Ẩn settings hint sau 3 giây
document.addEventListener('DOMContentLoaded', function() {
    const settingsHint = document.getElementById('settingsHint');
    if (settingsHint) {
        setTimeout(() => {
            settingsHint.style.display = 'none';
        }, 3000);
    }
    
    // Khởi tạo WebSocket connection
    if (window.initWebSocket) {
        window.initWebSocket();
        
        // Kiểm tra và tự động join lại order room nếu có payment đang pending
        const currentOrderCode = localStorage.getItem('current_order_code');
        const isPaymentInProgress = localStorage.getItem('payment_in_progress') === 'true';
        
        if (currentOrderCode && isPaymentInProgress && window.socketManager) {
            
            // Đợi WebSocket kết nối xong rồi mới join
            setTimeout(() => {
                if (window.socketManager.isSocketConnected()) {
                    window.socketManager.joinOrder(currentOrderCode);
                    
                    // Đăng ký listener cho payment status update
                    window.socketManager.on('payment_status_update', (data) => {
                        
                        if (data.status === 'PAID' && data.orderCode === currentOrderCode) {
                            
                            // Cleanup payment state
                            window.cleanupPaymentState(currentOrderCode);
                            
                            // Hiển thị kết quả thành công
                            if (window.pricingCalculator) {
                                window.pricingCalculator.showSuccessResult(data.websiteId || 'unknown', data.amount || 0);
                            }
                        }
                    });
                } else {
                    setTimeout(() => {
                        if (window.socketManager.isSocketConnected()) {
                            window.socketManager.joinOrder(currentOrderCode);
                        }
                    }, 2000);
                }
            }, 1000);
        }
    }
});
