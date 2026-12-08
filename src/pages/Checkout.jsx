import React, { useState, useEffect } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useCart } from '../context/CartContext';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useStore } from '../context/StoreContext';
import { useNotification } from '../context/NotificationContext';
import { orderService, paymentService, couponService } from '../services/api';
import { CheckCircle2, CreditCard, Banknote, ShieldCheck, ArrowLeft, ArrowRight, Package, Globe, Settings } from 'lucide-react';
import OrderSummary from '../components/OrderSummary';
import BrandLogo from '../components/common/BrandLogo';
import '../EthnicEdit.css';

const inr = (n) => '₹' + Number(n).toLocaleString('en-IN');

export default function Checkout() {
  const { cartItems, cartSubtotal, discount, appliedCoupon, setAppliedCoupon, removeCoupon, clearCart } = useCart();
  const { user, isAuthenticated } = useAuth();
  const { lang, setLang, t, isTamil } = useLanguage();
  const { storeSettings, storeName } = useStore();
  const { showNotification } = useNotification();
  const navigate = useNavigate();
  const location = useLocation();

  const activeCouponCode = appliedCoupon?.code || location.state?.appliedCoupon || '';
  const couponDiscount = appliedCoupon ? (appliedCoupon.discount_amount ?? appliedCoupon.discount ?? 0) : 0;
  const finalTotal = Math.max(0, cartSubtotal - couponDiscount);

  const [formData, setFormData] = useState({
    name: user?.name || '',
    email: user?.email || '',
    phone: user?.phone || '',
    address: user?.address || '',
    city: 'Chennai',
    state: 'Tamil Nadu',
    pincode: '600017',
    paymentMethod: 'ONLINE'
  });

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [completedOrder, setCompletedOrder] = useState(null);
  const [pendingOrder, setPendingOrder] = useState(null);

  // Revalidate any previously applied coupon on mount so admin-disabled coupons are immediately removed
  useEffect(() => {
    if (!activeCouponCode || cartItems.length === 0) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await couponService.applyCoupon({
          code: activeCouponCode,
          subtotal: cartSubtotal,
          items: cartItems.map((item) => ({
            product_id: item.id,
            id: item.id,
            category: item.category,
            price: item.price,
            quantity: item.quantity
          }))
        });
        if (!cancelled && res.success) {
          const disc = Math.round(parseFloat(res.discount_amount ?? res.discount ?? 0));
          setAppliedCoupon({ code: activeCouponCode, discount: disc, discount_amount: disc });
        }
      } catch (err) {
        if (!cancelled) {
          removeCoupon();
          setPendingOrder(null);
          const msg = 'This coupon has expired or is no longer available. Your order total has been updated.';
          setError(msg);
          showNotification(msg, 'warning', 4000);
        }
      }
    })();
    return () => { cancelled = true; };
  }, [activeCouponCode, cartSubtotal]);

  const handleInputChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
  };

  const handlePlaceOrder = async (e) => {
    e.preventDefault();
    if (!cartItems.length) {
      setError('Your shopping bag is empty.');
      return;
    }
    setLoading(true);
    setError('');

    try {
      // Revalidate coupon right before creating order/payment so disabled coupons never slip through
      if (activeCouponCode) {
        try {
          await couponService.applyCoupon({
            code: activeCouponCode,
            subtotal: cartSubtotal,
            items: cartItems.map((item) => ({
              product_id: item.id,
              id: item.id,
              category: item.category,
              price: item.price,
              quantity: item.quantity
            }))
          });
        } catch (cpnErr) {
          removeCoupon();
          setPendingOrder(null);
          const msg = 'This coupon has expired or is no longer available. Your order total has been updated.';
          setError(msg);
          showNotification(msg, 'warning', 4000);
          setLoading(false);
          return;
        }
      }

      const orderPayload = {
        items: cartItems.map((item) => ({
          product_id: typeof item.id === 'number' ? item.id : 1,
          product_name: item.name,
          quantity: item.quantity,
          unit_price: item.price,
          image_url: item.image_url
        })),
        shipping_address: `${formData.address}, ${formData.city}, ${formData.state} - ${formData.pincode}`,
        customer_name: formData.name,
        customer_email: formData.email,
        customer_phone: formData.phone,
        recipient_name: formData.name,
        recipient_phone: formData.phone,
        recipient_email: formData.email,
        payment_method: formData.paymentMethod,
        subtotal: cartSubtotal,
        discount: couponDiscount,
        coupon_code: activeCouponCode || null,
        total_amount: finalTotal
      };

      let createdOrder = pendingOrder;

      // Only create order in DB once per checkout attempt to prevent duplicate records
      if (!createdOrder) {
        const res = await orderService.createOrder(orderPayload);
        try { window.dispatchEvent(new Event('orders_updated')); } catch (e) {}
        try { localStorage.setItem('tee_orders_last_updated', Date.now().toString()); } catch (e) {}
        createdOrder = (res.success && res.order) ? res.order : {
          id: 'ord_' + Date.now(),
          order_number: 'TEE-' + Math.floor(100000 + Math.random() * 900000),
          total_amount: finalTotal,
          created_at: new Date().toISOString(),
          recipient_name: formData.name,
          shipping_address: orderPayload.shipping_address,
          payment_method: formData.paymentMethod,
          items: orderPayload.items
        };
        setPendingOrder(createdOrder);
      }

      if (formData.paymentMethod === 'ONLINE') {
        try {
          // Ensure Razorpay SDK is loaded with timeout
          if (!window.Razorpay) {
            await new Promise((resolve) => {
              let settled = false;
              const done = (ok) => { if (!settled) { settled = true; clearTimeout(timer); resolve(ok); } };
              const timer = setTimeout(() => done(false), 8000);
              const script = document.createElement('script');
              script.src = 'https://checkout.razorpay.com/v1/checkout.js';
              script.onload = () => done(Boolean(window.Razorpay));
              script.onerror = () => done(false);
              document.body.appendChild(script);
            });
          }

          if (!window.Razorpay) {
            setLoading(false);
            setError('Online payment SDK could not be loaded. Please check your connection and try again.');
            return;
          }

          const payRes = await paymentService.createOrder({
            order_id: createdOrder.id,
            amount: createdOrder.total_amount,
            receipt: createdOrder.order_number
          });

          if (window.Razorpay && payRes?.order && payRes?.keyId) {
            const options = {
              key: payRes.keyId,
              amount: payRes.order.amount || Math.round(finalTotal * 100),
              currency: payRes.order.currency || 'INR',
              name: storeName,
              description: `Heritage Order #${createdOrder.order_number}`,
              order_id: (payRes.order.id && !payRes.is_simulation) ? payRes.order.id : undefined,
              prefill: {
                name: formData.name,
                email: formData.email,
                contact: formData.phone
              },
              theme: { color: '#390b2c' },
              handler: async (response) => {
                try {
                  const verifyRes = await paymentService.verifyPayment({
                    razorpay_order_id: response.razorpay_order_id,
                    razorpay_payment_id: response.razorpay_payment_id,
                    razorpay_signature: response.razorpay_signature,
                    order_id: createdOrder.id
                  });
                  if (!verifyRes?.success) {
                    setLoading(false);
                    setError(verifyRes?.message || 'Payment verification failed on server. Please contact support.');
                    return;
                  }
                  clearCart();
                  setPendingOrder(null);
                  setCompletedOrder({
                    ...createdOrder,
                    payment_status: 'paid',
                    razorpay_payment_id: response.razorpay_payment_id
                  });
                  setLoading(false);
                } catch (vErr) {
                  setLoading(false);
                  setError(vErr.response?.data?.message || vErr.message || 'Payment verification failed on server.');
                }
              },
              modal: {
                backdropclose: true,
                escape: true,
                ondismiss: () => {
                  setLoading(false);
                  setError('Online payment window was closed before completing payment. You can retry or choose Cash on Delivery.');
                }
              }
            };
            const rzp = new window.Razorpay(options);
            rzp.on('payment.failed', function (resp) {
              setLoading(false);
              setError(`Payment Failed: ${resp.error?.description || 'Transaction declined'}. Please retry or choose Cash on Delivery.`);
            });
            rzp.open();
            return;
          } else {
            setLoading(false);
            setError('Unable to initialize payment order. Please try again.');
            return;
          }
        } catch (payErr) {
          console.error('Online payment gateway error:', payErr);
          if (payErr.response?.data?.couponInvalid) {
            removeCoupon();
            setPendingOrder(null);
            const msg = 'This coupon has expired or is no longer available. Your order total has been updated.';
            setError(msg);
            showNotification(msg, 'warning', 4000);
            setLoading(false);
            return;
          }
          setLoading(false);
          setError(payErr.response?.data?.message || 'Unable to connect to the online payment gateway. Please retry or choose Cash on Delivery.');
          return;
        }
      }

      // COD Order completion
      clearCart();
      setPendingOrder(null);
      setCompletedOrder(createdOrder);
    } catch (err) {
      if (err.response?.data?.couponInvalid) {
        removeCoupon();
        setPendingOrder(null);
        const msg = 'This coupon has expired or is no longer available. Your order total has been updated.';
        setError(msg);
        showNotification(msg, 'warning', 4000);
        setLoading(false);
        return;
      }
      console.error('Checkout order error:', err);
      setError(err.response?.data?.message || 'Failed to place order. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  // Success Screen
  if (completedOrder) {
    return (
      <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'radial-gradient(ellipse at 50% 0%, rgba(111,31,78,0.5), transparent 70%), #12020e', color: '#fff', padding: '40px 20px' }}>
        <div style={{ maxWidth: '600px', margin: 'auto', background: 'linear-gradient(160deg, #3a0b2d, #230419)', border: '1px solid var(--line)', borderRadius: '28px', padding: '48px 36px', textAlign: 'center', boxShadow: '0 24px 64px rgba(0,0,0,0.6)' }}>
          <div style={{ width: '68px', height: '68px', borderRadius: '50%', background: 'linear-gradient(135deg, #4ade80, #16a34a)', display: 'grid', placeItems: 'center', margin: '0 auto 20px', color: '#fff' }}>
            <CheckCircle2 size={38} />
          </div>

          <div className="kick" style={{ color: 'var(--gold2)', fontSize: '12px', letterSpacing: '0.2em', textTransform: 'uppercase', marginBottom: '6px' }}>
            Order Confirmed
          </div>
          <h1 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '36px', color: 'var(--gold2)', margin: '0 0 12px' }}>
            Thank You, {completedOrder.recipient_name || user?.name || 'Patron'}!
          </h1>
          <p style={{ opacity: 0.85, fontSize: '15px', lineHeight: 1.6, marginBottom: '24px' }}>
            Your curated heirloom pieces are now reserved. An order confirmation and logistics itinerary has been dispatched to your email.
          </p>

          <div style={{ background: 'rgba(255,240,208,0.05)', border: '1px solid var(--line)', borderRadius: '16px', padding: '20px', textAlign: 'left', marginBottom: '28px', fontSize: '14px', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ opacity: 0.7 }}>Order Reference:</span>
              <span style={{ fontWeight: 600, color: 'var(--gold2)', letterSpacing: '0.04em' }}>
                #{completedOrder.order_number}
              </span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ opacity: 0.7 }}>Total Amount:</span>
              <span style={{ fontWeight: 600 }}>{inr(completedOrder.total_amount)}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ opacity: 0.7 }}>Payment Mode:</span>
              <span style={{ fontWeight: 500 }}>{completedOrder.payment_method === 'COD' ? 'Cash on Delivery' : 'Online Payment'}</span>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ opacity: 0.7 }}>Estimated Delivery:</span>
              <span style={{ color: '#4ade80', fontWeight: 500 }}>Within 3-5 Business Days</span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '14px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <Link to={`/track-order/${completedOrder.order_number}`} className="gbtn">
              Track Order Live <ArrowRight size={14} style={{ marginLeft: '4px' }} />
            </Link>
            <Link to="/" style={{ padding: '12px 24px', borderRadius: '999px', border: '1px solid var(--line)', color: 'var(--cream)', textDecoration: 'none', fontSize: '14px' }}>
              Return to Home
            </Link>
          </div>
        </div>

        <div style={{ marginTop: 'auto', textAlign: 'center', fontSize: '12px', opacity: 0.7, paddingTop: '32px' }}>
          Powered by <a href="https://www.aminoid.in/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold2)', textDecoration: 'none' }}>Aminoid</a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100vh', display: 'flex', flexDirection: 'column', background: 'var(--bg)', color: 'var(--cream)' }}>
      {/* Header */}
      <header className="nav sc" style={{ position: 'sticky', top: 0, zIndex: 100 }}>
        <Link className="brand" to="/" aria-label={`${storeName} home`}>
          <BrandLogo />
          <span>
            <b>{storeName}</b>
            <small>{storeSettings.tagline || t('heroSubtitle', 'Tradition, Beautifully Curated.')}</small>
          </span>
        </Link>
        <nav className="menu open" style={{ display: 'flex', alignItems: 'center' }}>
          <Link to="/">{t('home', 'Home')}</Link>
          <Link to="/shop">{t('catalogue', 'Catalogue')}</Link>
          <Link to="/cart">{t('bag', 'Bag')}</Link>
          <span style={{ color: 'var(--gold2)', fontWeight: 600 }}>{t('checkoutTitle', 'Checkout')}</span>
          {isAuthenticated && <Link to="/settings">{t('settings', 'Settings')}</Link>}
        </nav>
      </header>

      {/* Main Container */}
      <main style={{ flex: 1, maxWidth: '1100px', width: '100%', margin: '0 auto', padding: '36px 20px' }}>
        <div style={{ marginBottom: '28px' }}>
          <Link to="/cart" style={{ color: 'var(--gold)', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px', textDecoration: 'none', marginBottom: '8px' }}>
            <ArrowLeft size={14} /> {t('adminBack', 'Back')}
          </Link>
          <h1 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '36px', color: 'var(--gold2)', margin: 0 }}>
            Secure Checkout
          </h1>
        </div>

        {error && (
          <div style={{ background: 'rgba(239,68,68,0.2)', border: '1px solid #ef4444', color: '#fca5a5', padding: '12px 16px', borderRadius: '12px', fontSize: '14px', marginBottom: '24px' }}>
            {error}
          </div>
        )}

        <form onSubmit={handlePlaceOrder} style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: '32px', alignItems: 'start' }}>
          {/* Shipping & Payment Details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
            {/* Shipping Address Section */}
            <div style={{ background: 'linear-gradient(160deg, #320726, #200318)', border: '1px solid var(--line)', borderRadius: '20px', padding: '28px' }}>
              <h2 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '22px', color: 'var(--gold2)', margin: '0 0 20px' }}>
                1. Delivery Address
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '16px' }}>
                <div>
                  <label style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--gold)', display: 'block', marginBottom: '6px' }}>
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    placeholder="Priya Sharma"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', background: 'rgba(255,240,208,0.06)', border: '1px solid var(--line)', color: '#fff', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--gold)', display: 'block', marginBottom: '6px' }}>
                    Email Address *
                  </label>
                  <input
                    type="email"
                    required
                    name="email"
                    value={formData.email}
                    onChange={handleInputChange}
                    placeholder="customer@vwalah.com"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', background: 'rgba(255,240,208,0.06)', border: '1px solid var(--line)', color: '#fff', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--gold)', display: 'block', marginBottom: '6px' }}>
                    Phone Number *
                  </label>
                  <input
                    type="tel"
                    required
                    name="phone"
                    value={formData.phone}
                    onChange={handleInputChange}
                    placeholder="+91 98765 43210"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', background: 'rgba(255,240,208,0.06)', border: '1px solid var(--line)', color: '#fff', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--gold)', display: 'block', marginBottom: '6px' }}>
                    PIN Code *
                  </label>
                  <input
                    type="text"
                    required
                    name="pincode"
                    value={formData.pincode}
                    onChange={handleInputChange}
                    placeholder="600017"
                    style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', background: 'rgba(255,240,208,0.06)', border: '1px solid var(--line)', color: '#fff', fontSize: '13px', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ marginTop: '16px' }}>
                <label style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--gold)', display: 'block', marginBottom: '6px' }}>
                  Street Address &amp; Landmark *
                </label>
                <textarea
                  rows={2}
                  required
                  name="address"
                  value={formData.address}
                  onChange={handleInputChange}
                  placeholder="Flat No, Building, Street, Area"
                  style={{ width: '100%', padding: '10px 14px', borderRadius: '12px', background: 'rgba(255,240,208,0.06)', border: '1px solid var(--line)', color: '#fff', fontSize: '13px', boxSizing: 'border-box' }}
                />
              </div>
            </div>

            {/* Payment Method Section */}
            <div style={{ background: 'linear-gradient(160deg, #320726, #200318)', border: '1px solid var(--line)', borderRadius: '20px', padding: '28px' }}>
              <h2 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '22px', color: 'var(--gold2)', margin: '0 0 20px' }}>
                2. Select Payment Method
              </h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '16px',
                    borderRadius: '14px',
                    border: formData.paymentMethod === 'COD' ? '1px solid var(--gold2)' : '1px solid var(--line)',
                    background: formData.paymentMethod === 'COD' ? 'rgba(212,175,55,0.12)' : 'rgba(255,240,208,0.03)',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="COD"
                    checked={formData.paymentMethod === 'COD'}
                    onChange={handleInputChange}
                  />
                  <Banknote size={20} style={{ color: 'var(--gold)' }} />
                  <div>
                    <b style={{ display: 'block', fontSize: '14px' }}>Cash on Delivery (COD)</b>
                    <small style={{ opacity: 0.7 }}>Pay upon verified receipt at your doorstep.</small>
                  </div>
                </label>

                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '12px',
                    padding: '16px',
                    borderRadius: '14px',
                    border: formData.paymentMethod === 'ONLINE' ? '1px solid var(--gold2)' : '1px solid var(--line)',
                    background: formData.paymentMethod === 'ONLINE' ? 'rgba(212,175,55,0.12)' : 'rgba(255,240,208,0.03)',
                    cursor: 'pointer'
                  }}
                >
                  <input
                    type="radio"
                    name="paymentMethod"
                    value="ONLINE"
                    checked={formData.paymentMethod === 'ONLINE'}
                    onChange={handleInputChange}
                  />
                  <CreditCard size={20} style={{ color: 'var(--gold)' }} />
                  <div>
                    <b style={{ display: 'block', fontSize: '14px' }}>Online Payment (UPI, Cards &amp; NetBanking)</b>
                    <small style={{ opacity: 0.7 }}>Instant confirmation via 256-bit encrypted gateway.</small>
                  </div>
                </label>
              </div>
            </div>
          </div>

          {/* Order Summary Sidebar */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ background: 'linear-gradient(160deg, #3a0b2d, #230419)', border: '1px solid var(--line)', borderRadius: '20px', padding: '20px 24px' }}>
              <h3 style={{ fontFamily: '"Cormorant Garamond", serif', fontSize: '19px', color: 'var(--gold2)', margin: '0 0 12px' }}>
                Items in Bag ({cartItems.length})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', maxHeight: '220px', overflowY: 'auto' }}>
                {cartItems.map((item) => (
                  <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span>{item.quantity} ×</span>
                      <span style={{ fontWeight: 500 }}>{item.name}</span>
                    </div>
                    <span style={{ fontWeight: 600 }}>{inr(item.price * item.quantity)}</span>
                  </div>
                ))}
              </div>
            </div>

            <OrderSummary
              title="Order Summary"
              subtotal={cartSubtotal}
              shippingFee={0}
              appliedCoupon={appliedCoupon}
              onCouponApplied={(couponObj) => {
                setAppliedCoupon(couponObj);
                setPendingOrder(null);
              }}
              onRemoveCoupon={() => {
                removeCoupon();
                setPendingOrder(null);
              }}
              items={cartItems}
              showCouponInput={true}
              footerNote="Safe & Encrypted 256-bit Checkout"
            />

            <button
              type="submit"
              className="gbtn"
              disabled={loading || !cartItems.length}
              style={{ justifyContent: 'center', padding: '14px 20px', fontSize: '15px', width: '100%' }}
            >
              {loading ? 'Processing Order...' : 'Confirm & Place Order →'}
            </button>
          </div>
        </form>
      </main>

      {/* Footer */}
      <footer style={{ marginTop: 'auto', borderTop: '1px solid var(--line)', padding: '24px', background: 'var(--panel)', fontSize: '13px' }}>
        <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
          <span>© {new Date().getFullYear()} {storeName}. All rights reserved.</span>
          <span>
            Powered by{' '}
            <a href="https://www.aminoid.in/" target="_blank" rel="noopener noreferrer" style={{ color: 'var(--gold2)', textDecoration: 'none', fontWeight: 500 }}>
              Aminoid
            </a>
          </span>

        </div>
      </footer>
    </div>
  );
}
