import React, { useState, useEffect } from "react";
import axios from "axios";
import {
  ShoppingCart, Package, Users, BarChart3, Search, Plus, Minus,
  Trash2, CheckCircle2, ArrowRightLeft, CreditCard, Banknote, Smartphone,
  PawPrint, FolderPlus, Upload, Download, Lock, LogOut, Tag, Sparkles
} from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000/api/v1";

const isValidWholeNumber = (val, min = 0) => {
  const str = String(val ?? "").trim();
  if (!/^\d+$/.test(str)) return false;
  return Number(str) >= min;
};

const formatApiError = (err, fallback) => {
  const detail = err?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((d) => {
        const field = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : "";
        return field ? `${field}: ${d.msg}` : d.msg;
      })
      .join("\n");
  }
  return err?.message || fallback;
};

export default function App() {
  const [adminPassword, setAdminPassword] = useState(() => localStorage.getItem("yw_admin_password") || "");
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [authChecking, setAuthChecking] = useState(true);
  const [loginInput, setLoginInput] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginLoading, setLoginLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("catalog");
  const [editingCustId, setEditingCustId] = useState(null);
  const [editCustForm, setEditCustForm] = useState({ name: "", phone: "", email: "", state_code: "KA", pet_name: "", pet_birthday: "", pet_notes: "" });
  const [bdayReminderDays, setBdayReminderDays] = useState(() => {
    const saved = localStorage.getItem("yw_bday_reminder_days");
    return saved !== null ? Number(saved) : 7;
  });

  const updateBdayReminderDays = (days) => {
    setBdayReminderDays(days);
    localStorage.setItem("yw_bday_reminder_days", String(days));
  };
  const [items, setItems] = useState([]);
  const [inventory, setInventory] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [report, setReport] = useState(null);

  // POS State
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [cart, setCart] = useState([]);
  const [selectedCustomerId, setSelectedCustomerId] = useState("");
  const [discount, setDiscount] = useState(0);
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponMsg, setCouponMsg] = useState("");
  const [coupons, setCoupons] = useState([]);
  const [newCoupon, setNewCoupon] = useState({
    code: "",
    description: "",
    discount_type: "PERCENT",
    discount_value: "10",
    min_order_amount: "0",
    max_discount_amount: "",
    valid_until: "",
    usage_limit: "",
  });
  const [paymentMode, setPaymentMode] = useState("UPI");
  const [receipt, setReceipt] = useState(null);
  const [error, setError] = useState("");

  // New Customer State
  const [showCustForm, setShowCustForm] = useState(false);
  const [newCust, setNewCust] = useState({ name: "", phone: "", email: "", state_code: "KA", pet_name: "", pet_birthday: "", pet_notes: "" });

  // Catalog Master State
  const [newProduct, setNewProduct] = useState({
    product_name: "",
    category: "Dog Food",
    brand: "",
    hsn_code: "2309",
    gst_rate: 18,
    sku: "",
    variant_name: "",
    unit_price: "",
    shop_floor_qty: 10,
    warehouse_qty: 50,
    has_expiry: true,
  });
  const [uploadStatus, setUploadStatus] = useState("");
  const [expiryAlertDays, setExpiryAlertDays] = useState(() => {
    const saved = localStorage.getItem("yw_expiry_alert_days");
    return saved !== null && !isNaN(Number(saved)) ? Number(saved) : 30;
  });

  const updateExpiryAlertDays = (val) => {
    const days = Math.max(1, Number(val) || 1);
    setExpiryAlertDays(days);
    localStorage.setItem("yw_expiry_alert_days", String(days));
  };
  const [hsnRules, setHsnRules] = useState([]);
  const [gstSyncStatus, setGstSyncStatus] = useState(null);
  const [newHsn, setNewHsn] = useState({ hsn_code: "", description: "Dog & Cat Food (Preparations used in animal feeding)", gst_rate: "18", effective_from: new Date().toISOString().slice(0, 10) });
  const [selectedVariantIds, setSelectedVariantIds] = useState([]);
  const [splitEdits, setSplitEdits] = useState({});
  const [highlightedSku, setHighlightedSku] = useState(null);
  const [cashReceived, setCashReceived] = useState("");
  const [splitErrors, setSplitErrors] = useState({});
  const [restockTarget, setRestockTarget] = useState(null);
  const [restockForm, setRestockForm] = useState({ quantity: 10, batch_number: "", expiry_date: "" });

  const fetchAll = async () => {
    const [catRes, invRes, custRes, repRes, hsnRes, syncRes, coupRes] = await Promise.allSettled([
      axios.get(`${API}/catalog/items`),
      axios.get(`${API}/inventory/`),
      axios.get(`${API}/customers/`),
      axios.get(`${API}/reports/summary`),
      axios.get(`${API}/catalog/hsn-rules`),
      axios.get(`${API}/catalog/hsn-rules/sync-status`),
      axios.get(`${API}/customers/coupons`),
    ]);
    if (catRes.status === "fulfilled") setItems(catRes.value.data);
    if (invRes.status === "fulfilled") setInventory(invRes.value.data);
    if (custRes.status === "fulfilled") setCustomers(custRes.value.data);
    if (repRes.status === "fulfilled") setReport(repRes.value.data);
    if (hsnRes?.status === "fulfilled") setHsnRules(hsnRes.value.data);
    if (syncRes?.status === "fulfilled") setGstSyncStatus(syncRes.value.data);
    if (coupRes?.status === "fulfilled") setCoupons(coupRes.value.data);
  };

  useEffect(() => {
    const reqInterceptor = axios.interceptors.request.use((config) => {
      const savedPw = localStorage.getItem("yw_admin_password") || "";
      if (savedPw) {
        config.headers = config.headers || {};
        config.headers["X-Admin-Password"] = savedPw;
      }
      return config;
    });

    const resInterceptor = axios.interceptors.response.use(
      (res) => res,
      (err) => {
        if (err?.response?.status === 401 && !err.config?.url?.includes("/auth/verify")) {
          localStorage.removeItem("yw_admin_password");
          setAdminPassword("");
          setIsUnlocked(false);
        }
        return Promise.reject(err);
      }
    );

    const checkAuth = async () => {
      try {
        const savedPw = localStorage.getItem("yw_admin_password") || "";
        const res = await axios.post(`${API}/auth/verify`, { password: savedPw }, { timeout: 45000 });
        if (res.data?.authenticated) {
          setIsUnlocked(true);
          fetchAll();
        }
      } catch (err) {
        const status = err?.response?.status;
        if (status === 401 || status === 403) {
          localStorage.removeItem("yw_admin_password");
          setAdminPassword("");
        }
        setIsUnlocked(false);
      } finally {
        setAuthChecking(false);
      }
    };

    checkAuth();

    return () => {
      axios.interceptors.request.eject(reqInterceptor);
      axios.interceptors.response.eject(resInterceptor);
    };
  }, []);

  
  const handleDownloadPdf = async (invoiceNumber) => {
    try {
      const res = await axios.get(`${API}/reports/invoice/${invoiceNumber}/pdf`, {
        responseType: "blob",
      });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.setAttribute("download", `${invoiceNumber}.pdf`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      alert("Failed to download PDF. Please make sure you are logged in and the server is awake.");
    }
  };

  const handleAdminLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    setLoginLoading(true);
    try {
      const res = await axios.post(`${API}/auth/verify`, { password: loginInput }, { timeout: 45000 });
      if (res.data?.authenticated) {
        localStorage.setItem("yw_admin_password", loginInput);
        setAdminPassword(loginInput);
        setLoginInput("");
        setIsUnlocked(true);
        fetchAll();
      }
    } catch (err) {
      if (err.code === "ECONNABORTED") {
        setLoginError("Server is waking up or unreachable. Please try again in a few seconds.");
      } else {
        setLoginError(formatApiError(err, "Incorrect admin password."));
      }
    } finally {
      setLoginLoading(false);
    }
  };

  const handleAdminLock = () => {
    localStorage.removeItem("yw_admin_password");
    setAdminPassword("");
    setIsUnlocked(false);
    setLoginInput("");
    setLoginError("");
  };

  const getExpiryStatus = (expiryDate, customDays = null) => {
    if (!expiryDate) return null;
    const threshold = customDays != null && customDays > 0 ? Number(customDays) : expiryAlertDays;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const exp = new Date(expiryDate);
    if (isNaN(exp.getTime())) return null;
    const diffDays = Math.ceil((exp - today) / (1000 * 60 * 60 * 24));
    if (diffDays < 0) return { label: `EXPIRED (${expiryDate})`, expired: true };
    if (diffDays <= threshold) return { label: `Exp soon: ${expiryDate} (≤${threshold}d)`, expired: false };
    return null;
  };

  const addToCart = (item) => {
    const expInfo = (item.has_expiry === false ? null : getExpiryStatus(item.expiry_date, item.expiry_alert_days));
    if (item.shop_floor_stock <= 0 || expInfo?.expired) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.variant_id === item.variant_id);
      if (existing) {
        if (existing.quantity >= item.shop_floor_stock) return prev;
        return prev.map((c) =>
          c.variant_id === item.variant_id ? { ...c, quantity: c.quantity + 1 } : c
        );
      }
      return [...prev, { ...item, quantity: 1 }];
    });
  };

  const updateQty = (variant_id, delta) => {
    setCart((prev) =>
      prev
        .map((c) => (c.variant_id === variant_id ? { ...c, quantity: c.quantity + delta } : c))
        .filter((c) => c.quantity > 0)
    );
  };

  const subtotal = cart.reduce((acc, c) => acc + c.unit_price * c.quantity, 0);
  const totalTax = cart.reduce(
    (acc, c) => acc + (c.unit_price * c.quantity * c.gst_rate) / 100,
    0
  );
  const grandTotal = Math.max(subtotal + totalTax - Number(discount || 0), 0);

  useEffect(() => {
    if (!appliedCoupon) return;
    if (cart.length === 0 || subtotal < Number(appliedCoupon.min_order_amount || 0)) {
      setAppliedCoupon(null);
      setDiscount(0);
      setCouponMsg(cart.length === 0 ? "" : `Coupon ${appliedCoupon.code} removed (min subtotal ₹${appliedCoupon.min_order_amount})`);
      return;
    }
    let calc = 0;
    if (appliedCoupon.discount_type === "PERCENT") {
      calc = (subtotal * Number(appliedCoupon.discount_value)) / 100;
      if (appliedCoupon.max_discount_amount != null && calc > Number(appliedCoupon.max_discount_amount)) {
        calc = Number(appliedCoupon.max_discount_amount);
      }
    } else {
      calc = Number(appliedCoupon.discount_value);
    }
    setDiscount(Math.min(Number(calc.toFixed(2)), subtotal + totalTax));
  }, [subtotal, totalTax, appliedCoupon, cart.length]);

  useEffect(() => {
    const codeClean = couponInput.trim().toUpperCase();
    if (!codeClean) {
      if (appliedCoupon) {
        setAppliedCoupon(null);
        setDiscount(0);
      }
      setCouponMsg("");
      return;
    }
    if (appliedCoupon && appliedCoupon.code === codeClean) return;
    if (cart.length === 0) return;

    const timer = setTimeout(() => {
      handleApplyCoupon(codeClean);
    }, 350);
    return () => clearTimeout(timer);
  }, [couponInput, cart.length]);

  const handleApplyCoupon = async (codeOverride = null) => {
    const codeToTry = (codeOverride ?? couponInput).trim().toUpperCase();
    if (!codeToTry) return;
    if (cart.length === 0) {
      setCouponMsg("Add items to the bill first before applying a coupon.");
      return;
    }
    setCouponMsg("");
    try {
      const res = await axios.post(`${API}/customers/coupons/validate`, {
        code: codeToTry,
        subtotal,
        tax_amount: totalTax,
      });
      const fullCoupon = coupons.find((c) => c.code === res.data.code) || res.data;
      setAppliedCoupon(fullCoupon);
      setCouponInput(res.data.code);
      setDiscount(res.data.discount_amount);
      setCouponMsg(`Applied ${res.data.code}: -₹${Number(res.data.discount_amount).toFixed(2)}`);
    } catch (err) {
      setAppliedCoupon(null);
      setCouponMsg(formatApiError(err, "Invalid coupon code."));
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput("");
    setCouponMsg("");
    setDiscount(0);
  };

  const handleCreateCoupon = async (e) => {
    e.preventDefault();
    try {
      const payload = {
        code: newCoupon.code.trim().toUpperCase() || null,
        description: newCoupon.description.trim() || null,
        discount_type: newCoupon.discount_type,
        discount_value: Number(newCoupon.discount_value),
        min_order_amount: Number(newCoupon.min_order_amount || 0),
        max_discount_amount: newCoupon.max_discount_amount ? Number(newCoupon.max_discount_amount) : null,
        valid_until: newCoupon.valid_until || null,
        usage_limit: newCoupon.usage_limit ? Number(newCoupon.usage_limit) : null,
      };
      const res = await axios.post(`${API}/customers/coupons`, payload);
      setNewCoupon({
        code: "",
        description: "",
        discount_type: "PERCENT",
        discount_value: "10",
        min_order_amount: "0",
        max_discount_amount: "",
        valid_until: "",
        usage_limit: "",
      });
      fetchAll();
      alert(`Coupon ${res.data.code} created!`);
    } catch (err) {
      alert(formatApiError(err, "Failed to create coupon."));
    }
  };

  const handleToggleCoupon = async (couponId) => {
    try {
      await axios.patch(`${API}/customers/coupons/${couponId}/toggle`);
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Failed to update coupon."));
    }
  };

  const handleDeleteCoupon = async (couponId) => {
    if (!window.confirm("Delete this coupon code?")) return;
    try {
      await axios.delete(`${API}/customers/coupons/${couponId}`);
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Failed to delete coupon."));
    }
  };

  const handleCheckout = async () => {
    setError("");
    try {
      const payload = {
        customer_id: selectedCustomerId ? Number(selectedCustomerId) : null,
        items: cart.map((c) => ({ variant_id: c.variant_id, quantity: c.quantity })),
        discount_amount: Number(discount || 0),
        coupon_code: appliedCoupon ? appliedCoupon.code : null,
        payment_mode: paymentMode,
      };
      const res = await axios.post(`${API}/pos/checkout`, payload);
      setReceipt(res.data);
      setCart([]);
      setCashReceived("");
      setDiscount(0);
      setAppliedCoupon(null);
      setCouponInput("");
      setCouponMsg("");
      fetchAll();
    } catch (err) {
      setError(formatApiError(err, "Checkout failed."));
    }
  };

  const handleReceiveStock = async (e) => {
    e.preventDefault();
    if (!restockTarget || !isValidWholeNumber(restockForm.quantity, 1)) return;
    try {
      await axios.post(`${API}/inventory/receive-stock`, {
        stock_id: restockTarget.id,
        quantity: Number(restockForm.quantity),
        batch_number: restockForm.batch_number,
        expiry_date: restockForm.expiry_date,
        expiry_alert_days: restockForm.expiry_alert_days ? Number(restockForm.expiry_alert_days) : null,
      });
      setRestockTarget(null);
      setRestockForm({ quantity: 10, batch_number: "", expiry_date: "", expiry_alert_days: "" });
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Failed to log received stock."));
    }
  };

  const isExpiringSoon = (dateStr, customDays = null) => {
    if (!dateStr) return false;
    const threshold = customDays != null && customDays > 0 ? Number(customDays) : expiryAlertDays;
    const exp = new Date(dateStr);
    const diffDays = (exp - new Date()) / (1000 * 60 * 60 * 24);
    return diffDays <= threshold;
  };

  const handleSaveSplit = async (group, shopQty, warehouseQty) => {
    try {
      await axios.post(`${API}/inventory/set-split`, {
        variant_id: (group.shopRow || group.warehouseRow).variant_id,
        shop_qty: shopQty,
        warehouse_qty: warehouseQty,
      });
      setSplitEdits((prev) => {
        const next = { ...prev };
        delete next[group.sku];
        return next;
      });
      await fetchAll();
    } catch (e) {
      setError(e.response?.data?.detail || "Failed to save stock split.");
    }
  };

  const handleTransferToFloor = async (variant_id) => {
    try {
      await axios.post(`${API}/inventory/transfer-to-floor`, { variant_id, quantity: 5 });
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Transfer failed."));
    }
  };

  const handleAddCustomer = async (e) => {
    e.preventDefault();
    try {
      const res = await axios.post(`${API}/customers/`, {
        ...newCust,
        email: newCust.email.trim() || null,
        pet_name: newCust.pet_name.trim() || null,
        pet_birthday: newCust.pet_birthday || null,
        pet_notes: newCust.pet_notes.trim() || null,
      });
      setNewCust({ name: "", phone: "", email: "", state_code: "KA", pet_name: "", pet_birthday: "", pet_notes: "" });
      setShowCustForm(false);
      await fetchAll();
      setSelectedCustomerId(res.data.id);
    } catch (err) {
      alert("Could not create customer (phone may already exist).");
    }
  };

  const handleCreateProduct = async (e) => {
    e.preventDefault();
    if (!isValidWholeNumber(newProduct.shop_floor_qty, 0) || !isValidWholeNumber(newProduct.warehouse_qty, 0)) {
      return;
    }
    try {
      await axios.post(`${API}/catalog/items`, {
        ...newProduct,
        gst_rate: Number(newProduct.gst_rate),
        unit_price: Number(newProduct.unit_price),
        shop_floor_qty: Number(newProduct.shop_floor_qty),
        warehouse_qty: Number(newProduct.warehouse_qty),
      });
      setNewProduct({
        product_name: "",
        category: "Dog Food",
        brand: "",
        hsn_code: "2309",
        gst_rate: 18,
        sku: "",
        variant_name: "",
        unit_price: "",
        shop_floor_qty: 10,
        warehouse_qty: 50,
        has_expiry: true,
      });
      setUploadStatus("Product added to catalog & inventory.");
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Failed to add product."));
    }
  };

  const toggleSelectVariant = (id) => {
    setSelectedVariantIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectAllVariants = () => {
    if (selectedVariantIds.length === items.length) {
      setSelectedVariantIds([]);
    } else {
      setSelectedVariantIds(items.map((i) => i.variant_id));
    }
  };

  const handleBulkDeleteProducts = async () => {
    if (selectedVariantIds.length === 0) return;
    if (!window.confirm(`Remove ${selectedVariantIds.length} selected product(s) from database?`)) return;
    try {
      const res = await axios.post(`${API}/catalog/items/bulk-delete`, {
        variant_ids: selectedVariantIds,
      });
      setCart((prev) => prev.filter((c) => !selectedVariantIds.includes(c.variant_id)));
      setSelectedVariantIds([]);
      const skippedMsg = res.data.skipped_invoiced
        ? ` (${res.data.skipped_invoiced} skipped because they appear on past invoices)`
        : "";
      setUploadStatus(`Removed ${res.data.deleted} product(s) from database.${skippedMsg}`);
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Bulk delete failed."));
    }
  };

  const handleDeleteProduct = async (variant_id, sku) => {
    if (!window.confirm(`Remove ${sku} from catalog and inventory?`)) return;
    try {
      await axios.delete(`${API}/catalog/items/${variant_id}`);
      setCart((prev) => prev.filter((c) => c.variant_id !== variant_id));
      setUploadStatus(`Removed ${sku} from database.`);
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Could not remove product."));
    }
  };

  const handleDeleteCustomer = async (customer_id, name) => {
    if (!window.confirm(`Remove customer ${name}?`)) return;
    try {
      await axios.delete(`${API}/customers/${customer_id}`);
      if (String(selectedCustomerId) === String(customer_id)) setSelectedCustomerId("");
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Could not remove customer."));
    }
  };

  const handleDeleteInvoice = async (invoice_id, invoice_number) => {
    if (!window.confirm(`Delete invoice ${invoice_number}? This will restore stock and update revenue totals.`)) return;
    try {
      await axios.delete(`${API}/reports/invoices/${invoice_id}`);
      fetchAll();
    } catch (err) {
      alert(formatApiError(err, "Could not delete invoice."));
    }
  };

  const handleCsvUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await axios.post(`${API}/catalog/bulk-upload`, formData);
      setUploadStatus(
        `Bulk upload complete: ${res.data.added} products added (${res.data.skipped_duplicates} existing SKUs updated).`
      );
      fetchAll();
    } catch (err) {
      alert("CSV upload failed: " + formatApiError(err, err.message));
    } finally {
      e.target.value = "";
    }
  };

  const downloadSampleCsv = () => {
    const csvContent =
      "product_name,category,brand,hsn_code,gst_rate,sku,variant_name,unit_price,shop_floor_qty,warehouse_qty\n" +
      "Pedigree Adult,Dog Food,Pedigree,2309,18,PED-ADL-3KG,Adult Chicken & Vegetables (3kg),750,12,40\n" +
      "Drools Puppy,Dog Food,Drools,2309,18,DRL-PUP-1KG,Focus Puppy Super Premium (1.2kg),520,15,60\n" +
      "Royal Canin Persian,Cat Food,Royal Canin,2309,18,RC-PER-2KG,Persian Adult Dry Cat Food (2kg),2150,8,25\n" +
      "M-PETS Cat Litter,Hygiene,M-PETS,2508,12,MP-LIT-10L,Bentonite Clumping Litter Lavender (10L),650,10,30\n";
    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "pet_store_catalog_template.csv";
    a.click();
  };

  const categories = ["All", ...new Set(items.map((i) => i.category))];
  const filteredItems = items.filter((i) => {
    const matchesCat = selectedCategory === "All" || i.category === selectedCategory;
    const matchesQuery =
      i.product_name.toLowerCase().includes(search.toLowerCase()) ||
      i.variant_name.toLowerCase().includes(search.toLowerCase()) ||
      i.sku.toLowerCase().includes(search.toLowerCase());
    return matchesCat && matchesQuery;
  });

  const handleSaveHsnRule = async (e) => {
    e.preventDefault();
    try {
      await axios.post(`${API}/catalog/hsn-rules`, {
        ...newHsn,
        gst_rate: parseFloat(newHsn.gst_rate),
      });
      setUploadStatus(`Saved GST rule: HSN ${newHsn.hsn_code} @ ${newHsn.gst_rate}% (effective ${newHsn.effective_from})`);
      setNewHsn({ hsn_code: "", description: "Dog & Cat Food (Preparations used in animal feeding)", gst_rate: "18", effective_from: new Date().toISOString().slice(0, 10) });
      fetchAll();
    } catch (err) {
      setUploadStatus(formatApiError(err, "Failed to save HSN tax rule"));
    }
  };

  const handleSyncGstPolicies = async () => {
    try {
      const res = await axios.post(`${API}/catalog/hsn-rules/sync`);
      setGstSyncStatus(res.data);
      setUploadStatus(`GST Policy Sync complete (${res.data.updated_count} rule(s) updated from ${res.data.source}).`);
      fetchAll();
    } catch (err) {
      setUploadStatus("Failed to sync GST policies.");
    }
  };

  const handleDeleteHsnRule = async (id) => {
    await axios.delete(`${API}/catalog/hsn-rules/${id}`);
    fetchAll();
  };

  const startEditingCustomer = (c) => {
    setEditingCustId(c.id);
    setEditCustForm({
      name: c.name || "",
      phone: c.phone || "",
      email: c.email || "",
      state_code: c.state_code || "KA",
      pet_name: c.pet_name || "",
      pet_birthday: c.pet_birthday || "",
      pet_notes: c.pet_notes || "",
    });
  };

  const handleSaveCustomerEdit = async (customerId) => {
    try {
      await axios.patch(`${API}/customers/${customerId}`, {
        name: editCustForm.name.trim(),
        phone: editCustForm.phone.trim(),
        email: editCustForm.email.trim() || null,
        state_code: editCustForm.state_code.trim().toUpperCase() || "KA",
        pet_name: editCustForm.pet_name.trim() || null,
        pet_birthday: editCustForm.pet_birthday || null,
        pet_notes: editCustForm.pet_notes.trim() || null,
      });
      setEditingCustId(null);
      fetchAll();
    } catch (err) {
      alert(err.response?.data?.detail || "Failed to update customer");
    }
  };

  const getDaysUntilBirthday = (bdayStr) => {
    if (!bdayStr) return null;
    const parts = bdayStr.split("-").map(Number);
    if (parts.length < 3 || !parts[1] || !parts[2]) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let nextBday = new Date(today.getFullYear(), parts[1] - 1, parts[2]);
    if (nextBday < today) {
      nextBday = new Date(today.getFullYear() + 1, parts[1] - 1, parts[2]);
    }
    return Math.round((nextBday - today) / (1000 * 60 * 60 * 24));
  };

  const upcomingBirthdays = customers
    .map((c) => ({ ...c, daysUntil: getDaysUntilBirthday(c.pet_birthday) }))
    .filter((c) => c.daysUntil !== null && c.daysUntil <= bdayReminderDays)
    .sort((a, b) => a.daysUntil - b.daysUntil);

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-300 text-sm">
          <PawPrint className="w-5 h-5 text-amber-500 animate-pulse" />
          <span>Verifying Wagtire Global LLP Terminal Access...</span>
        </div>
      </div>
    );
  }

  if (!isUnlocked) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
        <div className="bg-white w-full max-w-sm rounded-2xl shadow-2xl p-6 sm:p-8 border border-slate-200">
          <div className="flex flex-col items-center text-center mb-6">
            <div className="bg-amber-500 p-3 rounded-xl text-slate-950 mb-3 shadow-sm">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-slate-900">Wagtire Global LLP Admin</h1>
            <p className="text-xs text-slate-500 mt-1">
              Enter your admin password to unlock POS, Inventory & Customer records
            </p>
          </div>

          <form onSubmit={handleAdminLogin} className="space-y-4">
            <div>
              <input
                type="password"
                required
                autoFocus
                placeholder="Admin Password"
                value={loginInput}
                onChange={(e) => setLoginInput(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            {loginError && (
              <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">
                {loginError}
              </p>
            )}

            <button
              type="submit"
              disabled={loginLoading}
              className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-semibold py-2.5 rounded-lg text-sm transition"
            >
              {loginLoading ? "Unlocking..." : "Unlock Terminal"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-100 text-slate-800 flex flex-col">
      <header className="bg-slate-900 text-white px-4 sm:px-6 py-3 flex flex-col md:flex-row md:items-center md:justify-between gap-3 shadow-md">
        <div className="flex items-center gap-2.5">
          <div className="bg-amber-500 p-2 rounded-lg text-slate-950">
            <PawPrint className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-bold text-lg leading-tight">Wagtire Global LLP</h1>
            <p className="text-xs text-slate-400">Unified Store & Warehouse Terminal</p>
          </div>
        </div>

        <nav className="flex gap-2 overflow-x-auto pb-1 md:pb-0 whitespace-nowrap">
          {[
            { id: "pos", label: "POS Terminal", icon: ShoppingCart },
            { id: "catalog", label: "Catalog Master", icon: FolderPlus },
            { id: "inventory", label: "Inventory & Bins", icon: Package },
            { id: "customers", label: "Customers & Loyalty", icon: Users },
            { id: "reports", label: "Sales & Audit", icon: BarChart3 },
          ].map((tab) => {
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-sm font-medium transition ${
                  activeTab === tab.id
                    ? "bg-amber-500 text-slate-950"
                    : "text-slate-300 hover:bg-slate-800"
                }`}
              >
                <Icon className="w-4 h-4" />
                {tab.label}
                {tab.id === "customers" && upcomingBirthdays.length > 0 && (
                  <span
                    className={`ml-1 px-1.5 py-0.5 text-[10px] font-bold rounded-full ${
                      activeTab === "customers"
                        ? "bg-slate-950 text-amber-400"
                        : "bg-rose-500 text-white"
                    }`}
                  >
                    {upcomingBirthdays.length}
                  </span>
                )}
              </button>
            );
          })}
          {adminPassword && (
            <button
              onClick={handleAdminLock}
              title="Lock POS Terminal"
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-sm font-medium text-rose-300 hover:bg-rose-950/60 hover:text-rose-200 border border-rose-800/60 transition"
            >
              <LogOut className="w-4 h-4" />
              Lock
            </button>
          )}
        </nav>
      </header>

      {/* TAB 1: POS & CHECKOUT */}
      {activeTab === "pos" && (
        <main className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 p-3 sm:p-6 max-w-7xl w-full mx-auto">
          <div className="lg:col-span-7 flex flex-col gap-4">
            <div className="bg-white p-4 rounded-xl shadow-sm flex flex-col gap-3">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-3 text-slate-400" />
                <input
                  type="text"
                  placeholder="Scan barcode or search SKU, brand, pet food variant..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      const q = search.trim().toLowerCase();
                      if (!q) return;
                      const exact = items.find(
                        (i) =>
                          (i.barcode && i.barcode.toLowerCase() === q) ||
                          (i.sku && i.sku.toLowerCase() === q)
                      );
                      const match = exact || (filteredItems.length === 1 ? filteredItems[0] : null);
                      if (match) {
                        addToCart(match);
                        setSearch("");
                      }
                    }
                  }}
                  className="w-full pl-10 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>
              <div className="flex gap-2 flex-wrap">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1 rounded-full text-xs font-medium ${
                      selectedCategory === cat
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {filteredItems.map((item) => {
                const expInfo = (item.has_expiry === false ? null : getExpiryStatus(item.expiry_date, item.expiry_alert_days));
                const disabledCard = item.shop_floor_stock <= 0 || expInfo?.expired;
                return (
                <div
                  key={item.variant_id}
                  onClick={() => addToCart(item)}
                  className={`bg-white p-4 rounded-xl shadow-sm border transition cursor-pointer flex flex-col justify-between ${
                    !disabledCard
                      ? "border-slate-200 hover:border-amber-500"
                      : "border-red-200 opacity-60 cursor-not-allowed"
                  }`}
                >
                  <div>
                    <div className="flex justify-between items-start gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wider text-amber-600">
                        {item.brand}
                      </span>
                      <span className="text-[11px] font-mono bg-slate-100 px-2 py-0.5 rounded text-slate-600">
                        {item.sku}
                      </span>
                    </div>
                    {expInfo && (
                      <div className={`mt-1.5 inline-block text-[11px] font-semibold px-2 py-0.5 rounded ${
                        expInfo.expired ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"
                      }`}>
                        {expInfo.label}
                      </div>
                    )}
                    <h3 className="font-semibold text-slate-900 mt-1">{item.variant_name}</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      HSN: {item.hsn_code} • GST {item.gst_rate}%
                    </p>
                  </div>

                  <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100">
                    <span className="font-bold text-base text-slate-900">
                      ₹{item.unit_price.toFixed(2)}
                    </span>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                        item.shop_floor_stock > 5
                          ? "bg-emerald-50 text-emerald-700"
                          : "bg-rose-50 text-rose-700"
                      }`}
                    >
                      Floor: {item.shop_floor_stock} left
                    </span>
                  </div>
                </div>
                            );})}
            </div>
          </div>

          <div className="lg:col-span-5 bg-white rounded-xl shadow-sm border border-slate-200 p-4 sm:p-5 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                <h2 className="font-bold text-base flex items-center gap-2">
                  <ShoppingCart className="w-4 h-4 text-amber-600" /> Current Order
                </h2>
                <button
                  onClick={() => setShowCustForm(!showCustForm)}
                  className="text-xs font-medium text-amber-600 hover:underline"
                >
                  + New Customer
                </button>
              </div>

              <div className="mt-3">
                <select
                  value={selectedCustomerId}
                  onChange={(e) => setSelectedCustomerId(e.target.value)}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm bg-slate-50"
                >
                  <option value="">Walk-in Customer (Intra-State KA)</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.phone}) • {c.loyalty_points} pts [{c.state_code}]
                    </option>
                  ))}
                </select>
              </div>

              {showCustForm && (
                <form onSubmit={handleAddCustomer} className="mt-3 p-3 bg-amber-50 rounded-lg space-y-2 text-xs">
                  <input
                    required
                    placeholder="Customer Name *"
                    value={newCust.name}
                    onChange={(e) => setNewCust({ ...newCust, name: e.target.value })}
                    className="w-full p-2 rounded border bg-white"
                  />
                  <div className="flex gap-2">
                    <input
                      required
                      placeholder="Phone *"
                      value={newCust.phone}
                      onChange={(e) => setNewCust({ ...newCust, phone: e.target.value })}
                      className="w-2/3 p-2 rounded border bg-white"
                    />
                    <input
                      placeholder="State (e.g. KA, TN)"
                      value={newCust.state_code}
                      onChange={(e) => setNewCust({ ...newCust, state_code: e.target.value.toUpperCase() })}
                      className="w-1/3 p-2 rounded border bg-white"
                    />
                  </div>
                  <input
                    type="email"
                    placeholder="Email (for auto birthday wishes)"
                    value={newCust.email}
                    onChange={(e) => setNewCust({ ...newCust, email: e.target.value })}
                    className="w-full p-2 rounded border bg-white"
                  />
                  <div className="flex gap-2">
                    <input
                      placeholder="Pet Name (e.g. Bruno)"
                      value={newCust.pet_name}
                      onChange={(e) => setNewCust({ ...newCust, pet_name: e.target.value })}
                      className="w-1/2 p-2 rounded border bg-white"
                    />
                    <div className="w-1/2">
                      <input
                        type={newCust.pet_birthday ? "date" : "text"}
                        placeholder="Pet Birthday"
                        title="Pet Birthday"
                        onFocus={(e) => (e.target.type = "date")}
                        onBlur={(e) => {
                          if (!e.target.value) e.target.type = "text";
                        }}
                        value={newCust.pet_birthday}
                        onChange={(e) => setNewCust({ ...newCust, pet_birthday: e.target.value })}
                        className="w-full p-2 rounded border bg-white text-slate-600"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      placeholder="Pet Breed / Notes (e.g. Shih Tzu puppy)"
                      value={newCust.pet_notes}
                      onChange={(e) => setNewCust({ ...newCust, pet_notes: e.target.value })}
                      className="w-full p-2 rounded border bg-white"
                    />
                    <select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          setNewCust({ ...newCust, pet_notes: e.target.value });
                        }
                      }}
                      className="w-full p-2 rounded border bg-white text-slate-700"
                    >
                      <option value="">Select Breed ▾</option>
                      <optgroup label="Dogs">
                        <option value="Indie">Indie</option>
                        <option value="Indian Spitz">Indian Spitz</option>
                        <option value="GSD">GSD</option>
                        <option value="Golden Retriever">Golden Retriever</option>
                        <option value="Poodle">Poodle</option>
                        <option value="Pug">Pug</option>
                        <option value="Shih Tzu">Shih Tzu</option>
                        <option value="Lab">Lab</option>
                        <option value="Beagle">Beagle</option>
                        <option value="Pomeranian">Pomeranian</option>
                      </optgroup>
                      <optgroup label="Cats">
                        <option value="Persian">Persian</option>
                        <option value="Himalayan">Himalayan</option>
                        <option value="Bengal Cat">Bengal Cat</option>
                        <option value="Siamese">Siamese</option>
                        <option value="Ragdoll">Ragdoll</option>
                        <option value="Maine Coon">Maine Coon</option>
                      </optgroup>
                    </select>
                  </div>
                  <button type="submit" className="w-full bg-slate-900 text-white py-1.5 rounded font-medium">
                    Save & Attach Customer
                  </button>
                </form>
              )}

              <div className="mt-4 space-y-2.5 max-h-64 overflow-y-auto">
                {cart.length === 0 ? (
                  <p className="text-sm text-slate-400 text-center py-10">
                    Click any product card to add to bill
                  </p>
                ) : (
                  cart.map((c) => (
                    <div key={c.variant_id} className="flex items-center justify-between bg-slate-50 p-2.5 rounded-lg">
                      <div className="pr-2">
                        <p className="text-sm font-medium text-slate-900">{c.variant_name}</p>
                        <p className="text-xs text-slate-500">
                          ₹{c.unit_price} × {c.quantity} (+{c.gst_rate}% GST)
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button onClick={() => updateQty(c.variant_id, -1)} className="p-1 bg-white border rounded">
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="text-sm font-semibold w-5 text-center">{c.quantity}</span>
                        <button onClick={() => updateQty(c.variant_id, 1)} className="p-1 bg-white border rounded">
                          <Plus className="w-3 h-3" />
                        </button>
                        <button onClick={() => updateQty(c.variant_id, -c.quantity)} className="p-1 text-rose-500 ml-1">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="pt-4 border-t border-slate-200 space-y-3 mt-4">
              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>₹{subtotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>GST (CGST + SGST / IGST)</span>
                  <span>₹{totalTax.toFixed(2)}</span>
                </div>
                <div className="pt-1">
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Tag className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Promo / Coupon Code"
                        value={couponInput}
                        disabled={Boolean(appliedCoupon)}
                        onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleApplyCoupon();
                          }
                        }}
                        className="w-full pl-8 pr-2 py-1.5 border border-slate-200 rounded-lg text-xs uppercase font-medium bg-slate-50 focus:bg-white focus:outline-none focus:ring-1 focus:ring-amber-500"
                      />
                    </div>
                    {appliedCoupon ? (
                      <button
                        type="button"
                        onClick={handleRemoveCoupon}
                        className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-rose-100 text-rose-700 hover:bg-rose-200"
                      >
                        Remove
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleApplyCoupon()}
                        className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800"
                      >
                        Apply
                      </button>
                    )}
                  </div>
                  {coupons.filter((c) => c.is_active).length > 0 && !appliedCoupon && (
                    <div className="flex flex-wrap gap-1 mt-1.5">
                      {coupons.filter((c) => c.is_active).slice(0, 4).map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => handleApplyCoupon(c.code)}
                          className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
                        >
                          {c.code} ({c.discount_type === "PERCENT" ? `${c.discount_value}%` : `₹${c.discount_value}`})
                        </button>
                      ))}
                    </div>
                  )}
                  {couponMsg && (
                    <p className={`text-[11px] mt-1 font-medium ${appliedCoupon ? "text-emerald-600" : "text-rose-600"}`}>
                      {couponMsg}
                    </p>
                  )}
                </div>

                <div className="flex justify-between items-center text-slate-600">
                  <span className="flex items-center gap-1.5">
                    Discount (₹)
                    {appliedCoupon && (
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                        AUTO: {appliedCoupon.code}
                      </span>
                    )}
                  </span>
                  <input
                    type="number"
                    min="0"
                    value={discount}
                    readOnly={Boolean(appliedCoupon)}
                    onChange={(e) => setDiscount(e.target.value)}
                    className={`w-24 text-right border rounded px-2 py-0.5 text-sm font-semibold ${
                      appliedCoupon ? "bg-emerald-50 border-emerald-200 text-emerald-700" : ""
                    }`}
                  />
                </div>
                <div className="flex justify-between font-bold text-lg text-slate-900 pt-2 border-t">
                  <span>Grand Total</span>
                  <span>₹{grandTotal.toFixed(2)}</span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {[
                  { id: "UPI", label: "UPI / GPay", icon: Smartphone },
                  { id: "CASH", label: "Cash", icon: Banknote },
                  { id: "CARD", label: "Card", icon: CreditCard },
                ].map((m) => {
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      onClick={() => setPaymentMode(m.id)}
                      className={`py-2 px-2 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                        paymentMode === m.id
                          ? "border-amber-500 bg-amber-50 text-amber-800"
                          : "border-slate-200 text-slate-600"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {m.label}
                    </button>
                  );
                })}
              </div>

              {paymentMode === "CASH" && (
                <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <label className="font-semibold text-amber-900">Amount Received (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="any"
                      placeholder={grandTotal.toFixed(2)}
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      className="w-28 px-2.5 py-1.5 border border-amber-300 rounded-lg bg-white text-right font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-amber-400"
                    />
                  </div>
                  {cashReceived !== "" && (
                    <div className="flex items-center justify-between pt-1.5 border-t border-amber-200/80">
                      <span className="font-semibold text-slate-700">
                        {Number(cashReceived) >= grandTotal ? "Change to Return" : "Short by"}
                      </span>
                      <span
                        className={`text-sm font-bold ${
                          Number(cashReceived) >= grandTotal ? "text-emerald-700" : "text-rose-600"
                        }`}
                      >
                        ₹{Math.abs(Number(cashReceived) - grandTotal).toFixed(2)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              {error && <p className="text-xs text-rose-600 font-medium">{error}</p>}

              <button
                disabled={cart.length === 0}
                onClick={handleCheckout}
                className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white font-bold py-3 rounded-xl shadow-sm transition"
              >
                Complete Sale & Generate Invoice
              </button>

              {receipt && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-xs text-emerald-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-bold">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    Invoice {receipt.invoice_number} Paid via {receipt.payment_mode}
                  </div>
                  <p>
                    Base: ₹{receipt.subtotal.toFixed(2)} | CGST: ₹{receipt.cgst.toFixed(2)} | SGST: ₹
                    {receipt.sgst.toFixed(2)} | IGST: ₹{receipt.igst.toFixed(2)}
                  </p>
                  <div className="flex items-center justify-between pt-1 gap-2 flex-wrap">
                    <p className="font-bold">Total Paid: ₹{receipt.grand_total.toFixed(2)}</p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          const cust = customers.find((c) => String(c.id) === String(receipt.customer_id || selectedCustomerId));
                          let rawPhone = (cust?.phone || "").replace(/\D/g, "");
                          if (!rawPhone) {
                            const entered = window.prompt("Enter customer's 10-digit WhatsApp number:");
                            if (!entered) return;
                            rawPhone = entered.replace(/\D/g, "");
                          }
                          if (rawPhone.length < 10) {
                            alert("Please enter a valid 10-digit phone number.");
                            return;
                          }
                          const phone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
                          const billUrl = `${API}/reports/invoice/${receipt.invoice_number}/pdf`;
                          const msg = `Dear Customer,\nThank you for shopping at YoursWaggly. As part of our green initiative, your digital bill awaits: ${billUrl}\nHappy Shopping.`;
                          const waUrl = `https://api.whatsapp.com/send?phone=${phone}&text=${encodeURIComponent(msg)}`;
                          window.open(waUrl, "_blank", "noopener,noreferrer");
                        }}
                        className="bg-green-600 hover:bg-green-700 text-white font-semibold px-2.5 py-1 rounded text-[11px]"
                      >
                        Send on WhatsApp
                      </button>
                      <a
                        href="#download-pdf" onClick={(e) => { e.preventDefault(); handleDownloadPdf(receipt.invoice_number); }}
                        rel="noreferrer"
                        className="bg-emerald-700 hover:bg-emerald-800 text-white font-semibold px-2.5 py-1 rounded text-[11px]"
                      >
                        Download PDF Invoice
                      </a>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </main>
      )}

      {/* TAB 2: CATALOG MASTER (ADD, BULK UPLOAD, OR REMOVE) */}
      {activeTab === "catalog" && (
        <main className="max-w-6xl w-full mx-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
          {uploadStatus && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-sm font-medium flex justify-between items-center">
              <span>{uploadStatus}</span>
              <button onClick={() => setUploadStatus("")} className="text-xs underline">Dismiss</button>
            </div>
          )}

          <div className="bg-white p-6 rounded-xl shadow-sm border border-slate-200 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-bold text-lg">Government GST Policy Slabs (HSN Master)</h2>
                <p className="text-xs text-slate-500">
                  Update or schedule GST rates by HSN code whenever CBIC revises slabs—applies automatically on the effective date across POS & invoices.
                </p>
              </div>
              <div className="flex items-center gap-2">
                {gstSyncStatus?.timestamp && (
                  <span className="text-[11px] font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-full">
                    Auto-Synced: {gstSyncStatus.timestamp}
                  </span>
                )}
                <button
                  type="button"
                  onClick={handleSyncGstPolicies}
                  className="text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-300 px-3 py-1 rounded-full transition"
                >
                  Check for Policy Updates
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveHsnRule} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end bg-slate-50 p-3.5 rounded-xl border border-slate-200 text-sm">
              <div className="lg:col-span-2">
                <label className="text-xs font-semibold text-slate-600">HSN Code<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input
                  required
                  placeholder="e.g. 2309"
                  value={newHsn.hsn_code}
                  onChange={(e) => setNewHsn({ ...newHsn, hsn_code: e.target.value })}
                  className="w-full mt-1 p-2 border rounded-lg bg-white font-mono"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-4">
                <label className="text-xs font-semibold text-slate-600">Category / Notification Note<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <select
                  value={newHsn.description}
                  onChange={(e) => setNewHsn({ ...newHsn, description: e.target.value })}
                  className="w-full mt-1 p-2 border rounded-lg bg-white"
                >
                  <option value="Dog & Cat Food (Preparations used in animal feeding)">Dog & Cat Food (Preparations used in animal feeding)</option>
                  <option value="Pet Treats, Biscuits & Chews">Pet Treats, Biscuits & Chews</option>
                  <option value="Veterinary Medicaments & Supplements">Veterinary Medicaments & Supplements</option>
                  <option value="Pet Shampoos, Grooming & Deodorizing Preparations">Pet Shampoos, Grooming & Deodorizing Preparations</option>
                  <option value="Plastic Pet Bowls, Feeders & Litter Trays">Plastic Pet Bowls, Feeders & Litter Trays</option>
                  <option value="Cat Litter & Mineral Absorbents">Cat Litter & Mineral Absorbents</option>
                  <option value="Saddlery, Harnesses, Collars & Leashes">Saddlery, Harnesses, Collars & Leashes</option>
                  <option value="Pet Chew Toys & Interactive Play Items">Pet Chew Toys & Interactive Play Items</option>
                  <option value="Pet Beds, Crates & Carriers">Pet Beds, Crates & Carriers</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="text-xs font-semibold text-slate-600">GST Slab (%)<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <select
                  value={newHsn.gst_rate}
                  onChange={(e) => setNewHsn({ ...newHsn, gst_rate: e.target.value })}
                  className="w-full mt-1 p-2 border rounded-lg bg-white"
                >
                  <option value="0">0% (Exempt)</option>
                  <option value="5">5%</option>
                  <option value="12">12%</option>
                  <option value="18">18%</option>
                  <option value="28">28%</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="text-xs font-semibold text-slate-600">Effective From<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input
                  type="date"
                  required
                  value={newHsn.effective_from}
                  onChange={(e) => setNewHsn({ ...newHsn, effective_from: e.target.value })}
                  className="w-full mt-1 p-2 border rounded-lg bg-white"
                />
              </div>
              <div className="lg:col-span-2">
                <button type="submit" className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2 px-3 rounded-lg">
                  Save Slab
                </button>
              </div>
            </form>

            <div className="overflow-x-auto">
              <div className="overflow-x-auto"><table className="w-full text-left text-sm min-w-[640px]">
                <thead className="bg-slate-50 text-slate-600 border-b text-xs uppercase">
                  <tr>
                    <th className="py-2 px-3">HSN Code</th>
                    <th className="py-2 px-3">Description</th>
                    <th className="py-2 px-3">GST Rate</th>
                    <th className="py-2 px-3">Effective Date</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {hsnRules.map((r) => {
                    const today = new Date().toISOString().slice(0, 10);
                    const isScheduled = r.effective_from > today;
                    return (
                      <tr key={r.id}>
                        <td className="py-2 px-3 font-mono font-semibold">{r.hsn_code}</td>
                        <td className="py-2 px-3 text-slate-600">{r.description || "—"}</td>
                        <td className="py-2 px-3 font-bold text-slate-900">{r.gst_rate}%</td>
                        <td className="py-2 px-3 text-xs font-mono">{r.effective_from}</td>
                        <td className="py-2 px-3">
                          <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                            isScheduled ? "bg-blue-50 text-blue-700" : "bg-emerald-50 text-emerald-700"
                          }`}>
                            {isScheduled ? "Scheduled" : "Active"}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            onClick={() => handleDeleteHsnRule(r.id)}
                            className="text-xs text-rose-600 hover:underline"
                          >
                            Remove
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6">
            <form onSubmit={handleCreateProduct} className="lg:col-span-7 bg-white p-4 sm:p-6 rounded-xl shadow-sm border border-slate-200 space-y-4">
              <h2 className="font-bold text-lg">Add Single Product & Variant</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div>
                  <label className="text-xs font-semibold text-slate-600">Product Parent Name<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    required
                    placeholder="e.g. Royal Canin Maxi"
                    value={newProduct.product_name}
                    onChange={(e) => setNewProduct({ ...newProduct, product_name: e.target.value })}
                    className="w-full mt-1 p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Brand<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    required
                    placeholder="e.g. Royal Canin, Whiskas, M-PETS"
                    value={newProduct.brand}
                    onChange={(e) => setNewProduct({ ...newProduct, brand: e.target.value })}
                    className="w-full mt-1 p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Category<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <select
                    value={newProduct.category}
                    onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })}
                    className="w-full mt-1 p-2 border rounded-lg bg-white"
                  >
                    <option>Dog Food</option>
                    <option>Cat Food</option>
                    <option>Treats</option>
                    <option>Toys</option>
                    <option>Hygiene</option>
                    <option>Accessories</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">SKU Code (Unique)<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    required
                    placeholder="e.g. RC-MAX-4KG"
                    value={newProduct.sku}
                    onChange={(e) => setNewProduct({ ...newProduct, sku: e.target.value.toUpperCase() })}
                    className="w-full mt-1 p-2 border rounded-lg font-mono"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-600">Variant Description<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    required
                    placeholder="e.g. Medium Puppy Dry Food (4kg)"
                    value={newProduct.variant_name}
                    onChange={(e) => setNewProduct({ ...newProduct, variant_name: e.target.value })}
                    className="w-full mt-1 p-2 border rounded-lg"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Unit Price (₹ excl. GST)<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                  <input
                    required
                    type="number"
                    step="0.01"
                    placeholder="1200"
                    value={newProduct.unit_price}
                    onChange={(e) => setNewProduct({ ...newProduct, unit_price: e.target.value })}
                    className="w-full mt-1 p-2 border rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">HSN Code<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <input
                      required
                      value={newProduct.hsn_code}
                      onChange={(e) => setNewProduct({ ...newProduct, hsn_code: e.target.value })}
                      className="w-full mt-1 p-2 border rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">GST %<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                    <select
                      value={newProduct.gst_rate}
                      onChange={(e) => setNewProduct({ ...newProduct, gst_rate: e.target.value })}
                      className="w-full mt-1 p-2 border rounded-lg bg-white"
                    >
                      <option value={0}>0%</option>
                      <option value={5}>5%</option>
                      <option value={12}>12%</option>
                      <option value={18}>18%</option>
                      <option value={28}>28%</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Initial Shop Floor Qty</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={newProduct.shop_floor_qty}
                    onChange={(e) => setNewProduct({ ...newProduct, shop_floor_qty: e.target.value })}
                    className={`w-full mt-1 p-2 border rounded-lg ${
                      newProduct.shop_floor_qty !== "" && !isValidWholeNumber(newProduct.shop_floor_qty, 0)
                        ? "border-rose-500 bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500"
                        : ""
                    }`}
                  />
                  {newProduct.shop_floor_qty !== "" && !isValidWholeNumber(newProduct.shop_floor_qty, 0) && (
                    <p className="text-[11px] font-medium text-rose-600 mt-1">
                      Invalid quantity: enter a whole number (e.g. 10)
                    </p>
                  )}
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">Initial Warehouse Qty</label>
                  <input
                    type="number"
                    min="0"
                    step="1"
                    inputMode="numeric"
                    value={newProduct.warehouse_qty}
                    onChange={(e) => setNewProduct({ ...newProduct, warehouse_qty: e.target.value })}
                    className={`w-full mt-1 p-2 border rounded-lg ${
                      newProduct.warehouse_qty !== "" && !isValidWholeNumber(newProduct.warehouse_qty, 0)
                        ? "border-rose-500 bg-rose-50 focus:outline-none focus:ring-2 focus:ring-rose-500"
                        : ""
                    }`}
                  />
                  {newProduct.warehouse_qty !== "" && !isValidWholeNumber(newProduct.warehouse_qty, 0) && (
                    <p className="text-[11px] font-medium text-rose-600 mt-1">
                      Invalid quantity: enter a whole number (e.g. 50)
                    </p>
                  )}
                </div>
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-700 pt-1 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newProduct.has_expiry}
                  onChange={(e) => setNewProduct({ ...newProduct, has_expiry: e.target.checked })}
                  className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                />
                <span>Track Expiry Date &amp; Expiry Alerts for this product (uncheck for toys, brushes, collars, bowls)</span>
              </label>
              <button type="submit" className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2.5 rounded-lg text-sm">
                Save Product to Database
              </button>
            </form>

            <div className="lg:col-span-5 bg-white p-4 sm:p-6 rounded-xl shadow-sm border border-slate-200 flex flex-col justify-between">
              <div className="space-y-3">
                <h2 className="font-bold text-lg">Bulk Import Catalog (CSV)</h2>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Download the CSV template, add all your store SKUs, prices, HSN codes, and initial stock counts, and upload it here to populate PostgreSQL at once.
                </p>
                <button
                  type="button"
                  onClick={downloadSampleCsv}
                  className="inline-flex items-center gap-2 text-xs font-semibold bg-amber-100 text-amber-900 hover:bg-amber-200 px-3.5 py-2 rounded-lg"
                >
                  <Download className="w-4 h-4" /> Download Sample CSV Template
                </button>
              </div>

              <label className="mt-6 border-2 border-dashed border-slate-300 hover:border-amber-500 rounded-xl p-8 flex flex-col items-center justify-center cursor-pointer transition bg-slate-50">
                <Upload className="w-8 h-8 text-slate-400 mb-2" />
                <span className="text-sm font-semibold text-slate-700">Click to Upload .CSV File</span>
                <span className="text-xs text-slate-500 mt-1">Creates Products, Variants & Stock Bins</span>
                <input type="file" accept=".csv,text/csv,text/plain,application/vnd.ms-excel" onChange={handleCsvUpload} className="hidden" />
              </label>
            </div>
          </div>

          {/* Existing Products List with Remove Button */}
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center">
              <div>
                <h2 className="font-bold text-lg">Current Catalog Items ({items.length})</h2>
                <p className="text-xs text-slate-500">Select multiple items or remove unused products from the database</p>
              </div>
              {selectedVariantIds.length > 0 && (
                <button
                  onClick={handleBulkDeleteProducts}
                  className="inline-flex items-center gap-1.5 text-xs font-semibold bg-rose-600 hover:bg-rose-700 text-white px-3.5 py-2 rounded-lg shadow-sm"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete Selected ({selectedVariantIds.length})
                </button>
              )}
            </div>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm min-w-[640px]">
              <thead className="bg-slate-50 text-slate-600 border-b">
                <tr>
                  <th className="py-3 px-4 w-10">
                    <input
                      type="checkbox"
                      checked={items.length > 0 && selectedVariantIds.length === items.length}
                      onChange={toggleSelectAllVariants}
                      className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                    />
                  </th>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Brand</th>
                  <th className="py-3 px-4">Product Variant</th>
                  <th className="py-3 px-4">Category</th>
                  <th className="py-3 px-4">Price</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => (
                  <tr key={item.variant_id} className={selectedVariantIds.includes(item.variant_id) ? "bg-amber-50/50" : ""}>
                    <td className="py-3 px-4">
                      <input
                        type="checkbox"
                        checked={selectedVariantIds.includes(item.variant_id)}
                        onChange={() => toggleSelectVariant(item.variant_id)}
                        className="rounded border-slate-300 text-amber-600 focus:ring-amber-500"
                      />
                    </td>
                    <td className="py-3 px-4 font-mono text-xs">{item.sku}</td>
                    <td className="py-3 px-4 font-semibold text-amber-700">{item.brand}</td>
                    <td className="py-3 px-4">{item.variant_name}</td>
                    <td className="py-3 px-4 text-slate-500">{item.category}</td>
                    <td className="py-3 px-4 font-semibold">₹{item.unit_price.toFixed(2)}</td>
                    <td className="py-3 px-4 text-right">
                      <button
                        onClick={() => handleDeleteProduct(item.variant_id, item.sku)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Remove
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        </main>
      )}

      {/* TAB 3: INVENTORY & WAREHOUSE BINS */}
      {activeTab === "inventory" && (
        <main className="max-w-6xl w-full mx-auto p-3 sm:p-6 space-y-4">
          <div className="bg-white border border-slate-200 px-4 py-3 rounded-xl flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-slate-700">
              <span className="font-semibold text-slate-900">Expiry Notification Window:</span>
              <span>Warn when batch expires within</span>
              <input
                type="number"
                min="1"
                max="365"
                value={expiryAlertDays}
                onChange={(e) => updateExpiryAlertDays(e.target.value)}
                className="w-16 px-2 py-1 border border-slate-300 rounded-lg font-bold text-center text-slate-900 bg-slate-50"
              />
              <span>days</span>
            </div>
            <div className="flex items-center gap-1.5">
              {[7, 15, 30, 60, 90].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => updateExpiryAlertDays(preset)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition ${
                    expiryAlertDays === preset
                      ? "bg-amber-500 text-slate-950"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  {preset}d
                </button>
              ))}
            </div>
          </div>

          {inventory.some((r) => r.quantity <= r.reorder_level || isExpiringSoon(r.expiry_date, r.expiry_alert_days)) && (
            <div
              onClick={() => {
                const target =
                  inventory.find((r) => r.quantity <= r.reorder_level) ||
                  inventory.find((r) => isExpiringSoon(r.expiry_date, r.expiry_alert_days));
                if (!target) return;
                const sku = target.sku || target.variant_id;
                setHighlightedSku(sku);
                const el = document.getElementById(`inv-row-${sku}`);
                if (el) {
                  el.scrollIntoView({ behavior: "smooth", block: "center" });
                }
                setTimeout(() => setHighlightedSku(null), 2500);
              }}
              className="bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 px-4 py-3 rounded-xl text-xs font-medium flex flex-wrap items-center justify-between gap-4 cursor-pointer transition-colors"
              title="Click to jump to the low-stock item"
            >
              <span>
                <strong>Attention Needed:</strong>{" "}
                {inventory.filter((r) => r.quantity <= r.reorder_level).length} bin(s) at or below reorder level •{" "}
                {inventory.filter((r) => isExpiringSoon(r.expiry_date, r.expiry_alert_days)).length} batch(es) expiring within {expiryAlertDays} days.
              </span>
              <span className="text-[11px] font-semibold underline">Jump to item →</span>
            </div>
          )}

          {restockTarget && (
            <form onSubmit={handleReceiveStock} className="bg-amber-50 border border-amber-200 p-4 rounded-xl flex flex-wrap items-end gap-3 text-xs">
              <div className="flex-1 min-w-[180px]">
                <p className="font-bold text-slate-900 text-sm">Receive Supplier Stock</p>
                <p className="text-slate-600">{restockTarget.variant_name} ({restockTarget.location_type})</p>
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Qty Received<span className="text-rose-500 font-bold ml-0.5">*</span></label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  inputMode="numeric"
                  required
                  value={restockForm.quantity}
                  onChange={(e) => setRestockForm({ ...restockForm, quantity: e.target.value })}
                  className={`w-28 p-2 border rounded-lg bg-white ${
                    restockForm.quantity !== "" && !isValidWholeNumber(restockForm.quantity, 1)
                      ? "border-rose-500 bg-rose-50"
                      : ""
                  }`}
                />
                {restockForm.quantity !== "" && !isValidWholeNumber(restockForm.quantity, 1) && (
                  <p className="text-[11px] font-medium text-rose-600 mt-1">Whole numbers only (min 1)</p>
                )}
              </div>
              <div>
                <label className="font-semibold text-slate-700 block mb-1">Batch # (Optional)</label>
                <input
                  placeholder="e.g. B-2026-11"
                  value={restockForm.batch_number}
                  onChange={(e) => setRestockForm({ ...restockForm, batch_number: e.target.value })}
                  className="w-32 p-2 border rounded-lg bg-white"
                />
              </div>
              {restockTarget.has_expiry !== false && (
                <>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Expiry Date</label>
                    <input
                      type="date"
                      value={restockForm.expiry_date}
                      onChange={(e) => setRestockForm({ ...restockForm, expiry_date: e.target.value })}
                      className="p-2 border rounded-lg bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Alert Window (Days)</label>
                    <input
                      type="number"
                      min="1"
                      max="365"
                      placeholder={`Default (${expiryAlertDays}d)`}
                      value={restockForm.expiry_alert_days || ""}
                      onChange={(e) => setRestockForm({ ...restockForm, expiry_alert_days: e.target.value })}
                      className="w-32 p-2 border rounded-lg bg-white"
                    />
                  </div>
                </>
              )}
              <div className="flex gap-2">
                <button type="submit" className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-4 py-2 rounded-lg">
                  Add Stock
                </button>
                <button type="button" onClick={() => setRestockTarget(null)} className="bg-white border px-3 py-2 rounded-lg">
                  Cancel
                </button>
              </div>
            </form>
          )}

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex justify-between items-center">
              <div>
                <h2 className="font-bold text-lg">Shop Floor & Warehouse Bin Inventory</h2>
                <p className="text-xs text-slate-500">Real-time SKU counts, batch expiry tracking, and supplier restocking</p>
              </div>
            </div>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm min-w-[640px]">
              <thead className="bg-slate-50 text-slate-600 border-b">
                <tr>
                  <th className="py-3 px-4">SKU</th>
                  <th className="py-3 px-4">Product Variant</th>
                  <th className="py-3 px-4">Batch / Expiry</th>
                  <th className="py-3 px-4">Shop Qty</th>
                  <th className="py-3 px-4">Warehouse Qty</th>
                  <th className="py-3 px-4">Total / Max</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {Object.values(
                  inventory.reduce((acc, row) => {
                    const key = row.sku || row.variant_id;
                    if (!acc[key]) {
                      acc[key] = {
                        sku: row.sku,
                        variant_id: row.variant_id,
                        variant_name: row.variant_name,
                        has_expiry: row.has_expiry,
                        expiry_alert_days: row.expiry_alert_days,
                        batch_number: row.batch_number,
                        expiry_date: row.expiry_date,
                        reorder_level: row.reorder_level,
                        shopRow: null,
                        warehouseRow: null,
                        totalRemaining: 0,
                      };
                    }
                    if (row.location_type === "SHOP_FLOOR") {
                      acc[key].shopRow = row;
                    } else {
                      acc[key].warehouseRow = row;
                    }
                    acc[key].totalRemaining += Number(row.quantity || 0);
                    return acc;
                  }, {})
                ).map((group) => {
                  const row = group.shopRow || group.warehouseRow;
                  const edit = splitEdits[group.sku] || {
                    shop: group.shopRow ? Number(group.shopRow.quantity || 0) : 0,
                    warehouse: group.warehouseRow ? Number(group.warehouseRow.quantity || 0) : 0,
                    received: 0,
                  };
                  const maxAllowed = group.totalRemaining + Number(edit.received || 0);
                  const currentSum = Number(edit.shop || 0) + Number(edit.warehouse || 0);
                  const isOverLimit = currentSum > maxAllowed;
                  return (
                  <tr
                    key={row.id}
                    id={`inv-row-${group.sku}`}
                    className={highlightedSku === group.sku ? "bg-rose-50 ring-2 ring-inset ring-rose-400 transition-colors" : "transition-colors"}
                  >
                    <td className="py-3 px-4 font-mono text-xs">{row.sku}</td>
                    <td className="py-3 px-4 font-medium">{row.variant_name}</td>

                    <td className="py-3 px-4 text-xs">
                      {row.has_expiry === false ? (
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] text-slate-400 bg-slate-100 px-2 py-0.5 rounded">Non-expiry item</span>
                          <button
                            type="button"
                            onClick={async () => {
                              await axios.patch(`${API}/inventory/variant/${row.variant_id}/expiry-alert`, { has_expiry: true });
                              fetchAll();
                            }}
                            className="text-[11px] text-amber-700 hover:underline"
                          >
                            + Enable expiry
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="mb-1 flex items-center gap-1">
                            <span className="text-[11px] text-slate-400">Alert:</span>
                            <input
                              type="number"
                              min="1"
                              max="365"
                              placeholder={`${expiryAlertDays}d`}
                              defaultValue={row.expiry_alert_days || ""}
                              onBlur={async (e) => {
                                const val = e.target.value ? Number(e.target.value) : null;
                                await axios.patch(`${API}/inventory/variant/${row.variant_id}/expiry-alert`, { expiry_alert_days: val });
                                fetchAll();
                              }}
                              className="w-14 px-1.5 py-0.5 text-[11px] border border-slate-200 rounded bg-slate-50 text-center font-semibold"
                              title="Custom expiry alert days for this product (leave blank for default)"
                            />
                            <span className="text-[11px] text-slate-400">days</span>
                            <button
                              type="button"
                              onClick={async () => {
                                await axios.patch(`${API}/inventory/variant/${row.variant_id}/expiry-alert`, { has_expiry: false });
                                fetchAll();
                              }}
                              className="ml-1.5 text-[10px] text-slate-400 hover:text-rose-600"
                              title="Disable expiry tracking for non-food items"
                            >
                              ✕ No expiry
                            </button>
                          </div>
                          {row.batch_number && <span className="font-mono bg-slate-100 px-1.5 py-0.5 rounded mr-1.5">{row.batch_number}</span>}
                          {row.expiry_date ? (
                            <span className={`px-2 py-0.5 rounded font-semibold ${(row.has_expiry !== false && isExpiringSoon(row.expiry_date, row.expiry_alert_days)) ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-slate-600"}`}>
                              Exp: {row.expiry_date}
                            </span>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min="0"
                        value={edit.shop}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value || 0));
                          const newWarehouse = Math.max(0, maxAllowed - val);
                          setSplitEdits((prev) => ({
                            ...prev,
                            [group.sku]: { ...edit, shop: val, warehouse: newWarehouse },
                          }));
                        }}
                        className={`w-16 px-2 py-1 border rounded text-xs font-bold text-center ${
                          isOverLimit ? "border-rose-500 bg-rose-50 text-rose-700" : "border-blue-200 bg-blue-50/40 text-blue-800"
                        }`}
                      />
                    </td>
                    <td className="py-3 px-4">
                      <input
                        type="number"
                        min="0"
                        value={edit.warehouse}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value || 0));
                          const newShop = Math.max(0, maxAllowed - val);
                          setSplitEdits((prev) => ({
                            ...prev,
                            [group.sku]: { ...edit, warehouse: val, shop: newShop },
                          }));
                        }}
                        className={`w-16 px-2 py-1 border rounded text-xs font-bold text-center ${
                          isOverLimit ? "border-rose-500 bg-rose-50 text-rose-700" : "border-purple-200 bg-purple-50/40 text-purple-800"
                        }`}
                      />
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <div className={`font-semibold ${isOverLimit ? "text-rose-600" : "text-slate-700"}`}>
                        {currentSum} / {maxAllowed}
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Rem: {group.totalRemaining} + Rec:{" "}
                        <input
                          type="number"
                          min="0"
                          value={edit.received}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value || 0));
                            setSplitEdits((prev) => ({
                              ...prev,
                              [group.sku]: { ...edit, received: val },
                            }));
                          }}
                          className="w-10 px-1 border border-slate-200 rounded text-[10px] text-center"
                        />
                      </div>
                      {isOverLimit && (
                        <div className="text-[10px] font-semibold text-rose-600 mt-0.5">
                          Exceeds remaining + received ({maxAllowed})!
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right space-x-2">
                      <button
                        onClick={() => {
                          setRestockTarget(row);
                          setRestockForm({ quantity: 10, batch_number: row.batch_number, expiry_date: row.expiry_date });
                        }}
                        className="inline-flex items-center gap-1 text-xs bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 px-2.5 py-1.5 rounded-lg font-medium"
                      >
                        + Receive
                      </button>
                      {splitEdits[group.sku] &&
                        (edit.shop !== (group.shopRow?.quantity ?? 0) ||
                          edit.warehouse !== (group.warehouseRow?.quantity ?? 0)) && (
                          <button
                            onClick={() => handleSaveSplit(group, edit.shop, edit.warehouse)}
                            disabled={edit.shop + edit.warehouse > maxAllowed}
                            className={`inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg ${
                              edit.shop + edit.warehouse > maxAllowed
                                ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                                : "bg-emerald-600 hover:bg-emerald-700 text-white"
                            }`}
                          >
                            Save
                          </button>
                        )}
                      {group.warehouseRow && (
                        <button
                          onClick={() => handleTransferToFloor(group.warehouseRow.variant_id)}
                          disabled={edit.warehouse < 5}
                          className={`inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 rounded-lg ${
                            edit.warehouse < 5
                              ? "bg-slate-200 text-slate-400 cursor-not-allowed"
                              : "bg-slate-900 hover:bg-slate-700 text-white"
                          }`}
                        >
                          <ArrowRightLeft className="w-3.5 h-3.5" /> Floor (+5)
                        </button>
                      )}
                    </td>
                  </tr>
                );})}
              </tbody>
            </table></div>
          </div>
        </main>
      )}

      {/* TAB 4: CUSTOMERS & LOYALTY */}
      {activeTab === "customers" && (
        <main className="max-w-7xl w-full mx-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
          {/* DISCOUNT & COUPON MANAGEMENT PANEL */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 shadow-sm space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-2">
                  <Tag className="w-5 h-5 text-amber-500" />
                  <h2 className="font-bold text-base sm:text-lg text-slate-900">
                    Discount & Coupon Management
                  </h2>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-slate-900 text-white">
                    {coupons.filter((c) => c.is_active).length} Active
                  </span>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Create promo codes or auto-generate loyalty coupons—applying a code in POS automatically calculates and deducts the discount.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const rand = Math.random().toString(36).substring(2, 7).toUpperCase();
                  setNewCoupon({ ...newCoupon, code: `WAGTIRE-${rand}` });
                }}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Auto-Generate Code
              </button>
            </div>

            <form onSubmit={handleCreateCoupon} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Coupon Code (blank to auto)</label>
                <input
                  type="text"
                  placeholder="e.g. WAGTIRE15"
                  value={newCoupon.code}
                  onChange={(e) => setNewCoupon({ ...newCoupon, code: e.target.value.toUpperCase() })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs uppercase font-semibold"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Discount Type</label>
                <select
                  value={newCoupon.discount_type}
                  onChange={(e) => setNewCoupon({ ...newCoupon, discount_type: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium"
                >
                  <option value="PERCENT">Percentage (%)</option>
                  <option value="FLAT">Flat Amount (₹)</option>
                </select>
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  {newCoupon.discount_type === "PERCENT" ? "Discount (%)" : "Discount (₹)"}
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={newCoupon.discount_value}
                  onChange={(e) => setNewCoupon({ ...newCoupon, discount_value: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                />
              </div>
              <div className="lg:col-span-2">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Min Bill Subtotal (₹)</label>
                <input
                  type="number"
                  min="0"
                  value={newCoupon.min_order_amount}
                  onChange={(e) => setNewCoupon({ ...newCoupon, min_order_amount: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="lg:col-span-3">
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">Valid Until (Optional)</label>
                <input
                  type="date"
                  value={newCoupon.valid_until}
                  onChange={(e) => setNewCoupon({ ...newCoupon, valid_until: e.target.value })}
                  className="w-full min-w-[160px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="sm:col-span-2 lg:col-span-5">
                <input
                  type="text"
                  placeholder="Campaign / Offer Note (e.g. Pet Birthday 15% Treat, First Visit Offer)"
                  value={newCoupon.description}
                  onChange={(e) => setNewCoupon({ ...newCoupon, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="lg:col-span-2">
                <input
                  type="number"
                  min="0"
                  placeholder="Max Cap ₹ (optional)"
                  value={newCoupon.max_discount_amount}
                  onChange={(e) => setNewCoupon({ ...newCoupon, max_discount_amount: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="lg:col-span-2">
                <input
                  type="number"
                  min="1"
                  placeholder="Usage Limit (optional)"
                  value={newCoupon.usage_limit}
                  onChange={(e) => setNewCoupon({ ...newCoupon, usage_limit: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
              </div>
              <div className="lg:col-span-3 flex items-center">
                <button
                  type="submit"
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-2 px-4 rounded-lg text-xs transition"
                >
                  + Create Coupon
                </button>
              </div>
            </form>

            {coupons.length === 0 ? (
              <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2.5">
                No coupons created yet. Create a coupon above (or leave the code blank to auto-generate one) and apply it during POS checkout.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 text-slate-500 uppercase text-[11px]">
                      <th className="py-2 pr-3">Code</th>
                      <th className="py-2 pr-3">Discount</th>
                      <th className="py-2 pr-3">Rules</th>
                      <th className="py-2 pr-3">Used</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {coupons.map((c) => (
                      <tr key={c.id} className="hover:bg-slate-50">
                        <td className="py-2.5 pr-3">
                          <span className="font-mono font-bold text-slate-900 bg-amber-100/80 border border-amber-200 px-2 py-0.5 rounded">
                            {c.code}
                          </span>
                          {c.description && <p className="text-[11px] text-slate-500 mt-0.5">{c.description}</p>}
                        </td>
                        <td className="py-2.5 pr-3 font-semibold text-emerald-700">
                          {c.discount_type === "PERCENT" ? `${c.discount_value}% OFF` : `₹${c.discount_value} FLAT OFF`}
                          {c.max_discount_amount != null && (
                            <span className="block text-[10px] text-slate-500 font-normal">
                              Max ₹{c.max_discount_amount}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          <div>Min bill: ₹{c.min_order_amount}</div>
                          {c.valid_until && <div className="text-[11px] text-slate-500">Expires: {c.valid_until}</div>}
                        </td>
                        <td className="py-2.5 pr-3 font-medium text-slate-700">
                          {c.used_count}{c.usage_limit ? ` / ${c.usage_limit}` : ""}
                        </td>
                        <td className="py-2.5 pr-3">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              c.is_active ? "bg-emerald-100 text-emerald-800" : "bg-slate-200 text-slate-600"
                            }`}
                          >
                            {c.is_active ? "Active" : "Paused"}
                          </span>
                        </td>
                        <td className="py-2.5 text-right space-x-2">
                          <button
                            type="button"
                            onClick={() => handleToggleCoupon(c.id)}
                            className="text-xs font-semibold text-amber-700 hover:underline"
                          >
                            {c.is_active ? "Pause" : "Activate"}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCoupon(c.id)}
                            className="text-xs font-semibold text-rose-600 hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* PET BIRTHDAY REMINDERS PANEL */}
          <div className="bg-amber-50/80 border border-amber-200 rounded-xl p-4 sm:p-5 shadow-sm">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="font-bold text-base sm:text-lg text-slate-900">
                    Pet Birthday Reminders
                  </h2>
                  <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-amber-500 text-slate-950">
                    {upcomingBirthdays.length} {upcomingBirthdays.length === 1 ? "Pet" : "Pets"}
                  </span>
                </div>
                <p className="text-xs text-slate-600 mt-0.5">
                  Automatically flags upcoming pet birthdays so you can send wishes or birthday treat offers.
                </p>
              </div>

              <div className="flex items-center gap-2 self-start sm:self-auto">
                <label className="text-xs font-semibold text-slate-700 whitespace-nowrap">
                  Remind me:
                </label>
                <select
                  value={bdayReminderDays}
                  onChange={(e) => updateBdayReminderDays(Number(e.target.value))}
                  className="text-xs font-medium border border-amber-300 rounded-lg px-2.5 py-1.5 bg-white text-slate-800"
                >
                  <option value={0}>On the birthday (Today)</option>
                  <option value={1}>1 day ahead</option>
                  <option value={3}>3 days ahead</option>
                  <option value={7}>7 days ahead</option>
                  <option value={14}>14 days ahead</option>
                  <option value={30}>30 days ahead</option>
                </select>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await axios.post(`${API}/customers/send-birthday-emails?reminder_days=${bdayReminderDays}`);
                      alert(res.data.message);
                    } catch (err) {
                      alert(formatApiError(err, "Could not send birthday emails."));
                    }
                  }}
                  className="text-xs font-semibold bg-slate-900 hover:bg-slate-700 text-white px-2.5 py-1 rounded-lg"
                >
                  Send Auto-Emails Now
                </button>
              </div>
            </div>

            {upcomingBirthdays.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500 bg-white/70 border border-amber-100 rounded-lg px-3 py-2.5">
                No pet birthdays falling within {bdayReminderDays === 0 ? "today" : `the next ${bdayReminderDays} day${bdayReminderDays === 1 ? "" : "s"}`}.
              </p>
            ) : (
              <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {upcomingBirthdays.map((petCust) => {
                  const cleanPhone = (petCust.phone || "").replace(/\D/g, "");
                  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
                  const petDisplay = petCust.pet_name || "your pet";
                  const waMsg = encodeURIComponent(
                    `🎂🐾 Happy Bark-day, ${petCust.pet_name || 'Birthday Paw-star'}! 🐶🎉

Hope your day is filled with extra treats, endless belly rubs, tail-wagging fun and absolutely ZERO bath time! 😂❤️

Stay cute, stay spoiled and keep stealing hearts!

Lots of love,
Team YoursWaggly 💕
Love Beyond the Bowl! 🐾x`
                  );
                  return (
                    <div
                      key={petCust.id}
                      className="bg-white border border-amber-200 rounded-lg p-3 flex flex-col justify-between gap-2 shadow-xs"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-sm text-slate-900">
                            {petCust.pet_name || "Unnamed Pet"}
                          </span>
                          <span
                            className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded-full ${
                              petCust.daysUntil === 0
                                ? "bg-rose-100 text-rose-700"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {petCust.daysUntil === 0
                              ? "Today!"
                              : petCust.daysUntil === 1
                              ? "Tomorrow"
                              : `In ${petCust.daysUntil} days`}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">
                          Parent: <span className="font-medium text-slate-800">{petCust.name}</span> ({petCust.phone})
                        </p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Birthday: {petCust.pet_birthday}
                          {petCust.pet_notes ? ` • ${petCust.pet_notes}` : ""}
                        </p>
                      </div>

                      {waPhone && (
                        <a
                          href={`https://api.whatsapp.com/send?phone=${waPhone}&text=${waMsg}`}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-1 inline-flex items-center justify-center text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white py-1.5 px-3 rounded-lg transition"
                        >
                          Send WhatsApp Wish
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
            <div className="p-5 border-b border-slate-100">
              <h2 className="font-bold text-lg">Customer Profiles & Pet Loyalty</h2>
            </div>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm min-w-[640px]">
              <thead className="bg-slate-50 text-slate-600 border-b">
                <tr>
                  <th className="py-3 px-4">Customer</th>
                  <th className="py-3 px-4">Phone</th>
                  <th className="py-3 px-4">Email</th>
                  <th className="py-3 px-4">State</th>
                  <th className="py-3 px-4">Pet Name</th>
                  <th className="py-3 px-4">Pet Birthday</th>
                  <th className="py-3 px-4">Breed / Notes</th>
                  <th className="py-3 px-4">Loyalty Points</th>
                  <th className="py-3 px-4">Lifetime Value</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customers.map((c) =>
                  editingCustId === c.id ? (
                    <tr key={c.id} className="bg-amber-50/60">
                      <td className="py-2.5 px-3">
                        <input
                          value={editCustForm.name}
                          onChange={(e) => setEditCustForm({ ...editCustForm, name: e.target.value })}
                          className="w-full px-2 py-1 text-xs border rounded bg-white"
                          placeholder="Customer Name"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          value={editCustForm.phone}
                          onChange={(e) => setEditCustForm({ ...editCustForm, phone: e.target.value })}
                          className="w-full px-2 py-1 text-xs border rounded bg-white"
                          placeholder="Phone"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="email"
                          value={editCustForm.email}
                          onChange={(e) => setEditCustForm({ ...editCustForm, email: e.target.value })}
                          className="w-full px-2 py-1 text-xs border rounded bg-white"
                          placeholder="Email"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          value={editCustForm.state_code}
                          onChange={(e) => setEditCustForm({ ...editCustForm, state_code: e.target.value.toUpperCase() })}
                          className="w-14 px-2 py-1 text-xs border rounded bg-white"
                          placeholder="KA"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          value={editCustForm.pet_name}
                          onChange={(e) => setEditCustForm({ ...editCustForm, pet_name: e.target.value })}
                          className="w-full px-2 py-1 text-xs border rounded bg-white"
                          placeholder="Pet Name"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          type="date"
                          value={editCustForm.pet_birthday}
                          onChange={(e) => setEditCustForm({ ...editCustForm, pet_birthday: e.target.value })}
                          className="px-2 py-1 text-xs border rounded bg-white"
                        />
                      </td>
                      <td className="py-2.5 px-3">
                        <input
                          value={editCustForm.pet_notes}
                          onChange={(e) => setEditCustForm({ ...editCustForm, pet_notes: e.target.value })}
                          className="w-full px-2 py-1 text-xs border rounded bg-white"
                          placeholder="Breed / Notes"
                        />
                      </td>
                      <td className="py-2.5 px-4 font-bold text-amber-600">{c.loyalty_points} pts</td>
                      <td className="py-2.5 px-4">₹{Number(c.lifetime_value).toFixed(2)}</td>
                      <td className="py-2.5 px-4 text-right whitespace-nowrap space-x-1.5">
                        <button
                          onClick={() => handleSaveCustomerEdit(c.id)}
                          className="text-xs font-semibold bg-slate-900 hover:bg-slate-700 text-white px-2.5 py-1 rounded"
                        >
                          Save
                        </button>
                        <button
                          onClick={() => setEditingCustId(null)}
                          className="text-xs font-medium text-slate-600 hover:text-slate-900 px-2 py-1 rounded border bg-white"
                        >
                          Cancel
                        </button>
                      </td>
                    </tr>
                  ) : (
                    <tr key={c.id}>
                      <td className="py-3 px-4 font-semibold">{c.name}</td>
                      <td className="py-3 px-4">{c.phone}</td>
                      <td className="py-3 px-4 text-slate-600">{c.email || "—"}</td>
                      <td className="py-3 px-4">{c.state_code}</td>
                      <td className="py-3 px-4 font-medium text-slate-800">{c.pet_name || "—"}</td>
                      <td className="py-3 px-4 text-slate-600">
                        {c.pet_birthday ? (
                          <span className="inline-flex items-center gap-1.5">
                            {c.pet_birthday}
                            {new Date(c.pet_birthday).getMonth() === new Date().getMonth() && (
                              <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">
                                B'day Month
                              </span>
                            )}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">{c.pet_notes || "—"}</td>
                      <td className="py-3 px-4 font-bold text-amber-600">{c.loyalty_points} pts</td>
                      <td className="py-3 px-4">₹{Number(c.lifetime_value).toFixed(2)}</td>
                      <td className="py-3 px-4 text-right whitespace-nowrap space-x-1.5">
                        {c.phone && (
                          <a
                            href={`https://api.whatsapp.com/send?phone=${(() => { const d = (c.phone || "").replace(/\D/g, ""); return d.length === 10 ? "91" + d : d; })()}&text=${encodeURIComponent(`🎂🐾 Happy Bark-day, ${c.pet_name || "Birthday Paw-star"}! 🐶🎉\n\nHope your day is filled with extra treats, endless belly rubs, tail-wagging fun and absolutely ZERO bath time! 😂❤️\n\nStay cute, stay spoiled and keep stealing hearts!\n\nLots of love,\nTeam YoursWaggly 💕\nLove Beyond the Bowl! 🐾x`)}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-2.5 py-1 rounded"
                          >
                            WhatsApp
                          </a>
                        )}
                        <button
                          onClick={() => startEditingCustomer(c)}
                          className="text-xs font-medium text-slate-700 hover:text-slate-950 border border-slate-200 hover:bg-slate-50 px-2.5 py-1 rounded"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteCustomer(c.id)}
                          className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:bg-rose-50 border border-rose-200 px-2.5 py-1 rounded"
                        >
                          <Trash2 className="w-3.5 h-3.5" /> Remove
                        </button>
                      </td>
                    </tr>
                  )
                )}
              </tbody>
            </table></div>
          </div>
        </main>
      )}

      {/* TAB 5: REPORTING & TENDER RECONCILIATION */}
      {activeTab === "reports" && report && (
        <main className="max-w-6xl w-full mx-auto p-3 sm:p-6 space-y-4 sm:space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <div className="bg-white p-5 rounded-xl border shadow-sm">
              <p className="text-xs text-slate-500 uppercase font-semibold">Total Revenue</p>
              <p className="text-2xl font-bold mt-1">₹{report.total_revenue.toFixed(2)}</p>
            </div>
            <div className="bg-white p-5 rounded-xl border shadow-sm">
              <p className="text-xs text-slate-500 uppercase font-semibold">UPI / GPay Tender</p>
              <p className="text-2xl font-bold text-emerald-600 mt-1">
                ₹{(report.tender_breakdown.UPI || 0).toFixed(2)}
              </p>
            </div>
            <div className="bg-white p-5 rounded-xl border shadow-sm">
              <p className="text-xs text-slate-500 uppercase font-semibold">Cash Drawer</p>
              <p className="text-2xl font-bold text-amber-600 mt-1">
                ₹{(report.tender_breakdown.CASH || 0).toFixed(2)}
              </p>
            </div>
            <div className="bg-white p-5 rounded-xl border shadow-sm">
              <p className="text-xs text-slate-500 uppercase font-semibold">Card Settlement</p>
              <p className="text-2xl font-bold text-blue-600 mt-1">
                ₹{(report.tender_breakdown.CARD || 0).toFixed(2)}
              </p>
            </div>
          </div>

          <div className="bg-white rounded-xl shadow-sm border overflow-hidden">
            <div className="p-4 border-b flex justify-between items-center">
              <div>
                <h2 className="font-bold">Audit Log: Recent Invoices</h2>
                <p className="text-xs text-slate-500">Download itemized tax summary for monthly GST filing</p>
              </div>
              <a
                href={`${API}/reports/export-csv`}
                download="wagtire_global_llp_gst_sales_report.csv"
                className="inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white px-3.5 py-2 rounded-lg shadow-sm"
              >
                Export GST CSV
              </a>
            </div>
            <div className="overflow-x-auto"><table className="w-full text-left text-sm min-w-[640px]">
              <thead className="bg-slate-50 text-slate-600 border-b">
                <tr>
                  <th className="py-3 px-4">Invoice #</th>
                  <th className="py-3 px-4">Payment Mode</th>
                  <th className="py-3 px-4">Grand Total</th>
                  <th className="py-3 px-4">Timestamp (UTC)</th>
                  <th className="py-3 px-4 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {report.recent_invoices.map((inv) => (
                  <tr key={inv.invoice_number}>
                    <td className="py-3 px-4 font-mono text-xs font-semibold">{inv.invoice_number}</td>
                    <td className="py-3 px-4">{inv.payment_mode}</td>
                    <td className="py-3 px-4 font-bold">₹{inv.grand_total.toFixed(2)}</td>
                    <td className="py-3 px-4 text-slate-500 text-xs">{inv.created_at}</td>
                    <td className="py-3 px-4 text-right">
                      <a
                        href="#download-pdf" onClick={(e) => { e.preventDefault(); handleDownloadPdf(inv.invoice_number); }}
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 px-2.5 py-1.5 rounded-lg border border-slate-200 mr-2"
                      >
                        PDF
                      </a>
                      <button
                        onClick={() => handleDeleteInvoice(inv.id, inv.invoice_number)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-rose-600 hover:bg-rose-50 px-2.5 py-1.5 rounded-lg border border-rose-200"
                      >
                        <Trash2 className="w-3.5 h-3.5" /> Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table></div>
          </div>
        </main>
      )}
    </div>
  );
}
