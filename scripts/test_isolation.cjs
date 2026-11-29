const path = require('path');
const jwt = require(path.join(__dirname, '../backend/node_modules/jsonwebtoken'));

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_jwt_key_123';
const BASE_URL = 'http://127.0.0.1:5000';

const SHOP_A = 'test_iso_shop_A_' + Date.now();
const SHOP_B = 'test_iso_shop_B_' + Date.now();

const tokenA = jwt.sign({ uid: 'user_A_' + Date.now(), shopId: SHOP_A, role: 'admin' }, JWT_SECRET);
const tokenB = jwt.sign({ uid: 'user_B_' + Date.now(), shopId: SHOP_B, role: 'admin' }, JWT_SECRET);

const headersA = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenA}` };
const headersB = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${tokenB}` };

const results = [];
function check(name, condition, details = {}) {
  results.push({ name, passed: Boolean(condition), details });
  console.log(`${condition ? '🛡️ PASS' : '❌ FAIL [SECURITY LEAK]'}: ${name} ${Object.keys(details).length ? '- ' + JSON.stringify(details) : ''}`);
}

async function runIsolationAudit() {
  console.log('================================================================');
  console.log('🔒 MULTI-TENANT CROSS-SHOP DATA ISOLATION AUDIT');
  console.log(`Targeting: Shop A [${SHOP_A}] vs Shop B [${SHOP_B}]`);
  console.log('================================================================\n');

  const prodAId = 'prod_iso_A_' + Date.now();
  const custAId = 'cust_iso_A_' + Date.now();
  const txAId = 'tx_iso_A_' + Date.now();
  const expAId = 'exp_iso_A_' + Date.now();

  // 1. Create Data in Shop A
  try {
    const pRes = await fetch(`${BASE_URL}/api/products`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        id: prodAId,
        name: 'Shop A Confidential Rice 25kg',
        category: 'Grains',
        sellingPrice: 1250,
        stock: 10
      })
    });
    check('Shop A: Create Confidential Product', pRes.ok);

    const cRes = await fetch(`${BASE_URL}/api/customers`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        id: custAId,
        name: 'Shop A VIP Customer',
        phone: '9998887770',
        balance: 500
      })
    });
    check('Shop A: Create Customer with Udhar', cRes.ok);

    const tRes = await fetch(`${BASE_URL}/api/transactions`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        id: txAId,
        totalAmount: 1250,
        paymentMethod: 'cash',
        items: [{ id: prodAId, name: 'Confidential Rice', qty: 1, price: 1250, total: 1250 }]
      })
    });
    check('Shop A: Create Sales Bill', tRes.ok);

    const eRes = await fetch(`${BASE_URL}/api/expenses`, {
      method: 'POST',
      headers: headersA,
      body: JSON.stringify({
        id: expAId,
        title: 'Confidential Shop A Electricity Bill',
        amount: 3500,
        category: 'Utilities'
      })
    });
    check('Shop A: Create Expense', eRes.ok);
  } catch (err) {
    console.error('Failed to setup Shop A data:', err);
    return;
  }

  console.log('\n--- TESTING IF SHOP B CAN READ SHOP A DATA ---\n');

  // Test 1: Shop B listing products
  try {
    const res = await fetch(`${BASE_URL}/api/products`, { headers: headersB });
    const list = await res.json();
    const leaked = Array.isArray(list) && list.some(p => p.id === prodAId || p.shopId === SHOP_A);
    check('Shop B cannot see Shop A products in GET /products', !leaked, { countShopB: list.length, leaked });
  } catch (err) {
    check('Shop B cannot see Shop A products', false, { error: err.message });
  }

  // Test 2: Shop B listing customers
  try {
    const res = await fetch(`${BASE_URL}/api/customers`, { headers: headersB });
    const list = await res.json();
    const leaked = Array.isArray(list) && list.some(c => c.id === custAId || c.shopId === SHOP_A);
    check('Shop B cannot see Shop A customers in GET /customers', !leaked, { countShopB: list.length, leaked });
  } catch (err) {
    check('Shop B cannot see Shop A customers', false, { error: err.message });
  }

  // Test 3: Shop B querying Shop A customer ledger
  try {
    const res = await fetch(`${BASE_URL}/api/customers/${custAId}/ledger`, { headers: headersB });
    const ledger = await res.json();
    const leaked = Array.isArray(ledger) && ledger.length > 0;
    check('Shop B cannot read Shop A customer ledger', !leaked, { ledgerEntries: Array.isArray(ledger) ? ledger.length : ledger });
  } catch (err) {
    check('Shop B cannot read Shop A customer ledger', false, { error: err.message });
  }

  // Test 4: Shop B listing transactions
  try {
    const res = await fetch(`${BASE_URL}/api/transactions?all=true`, { headers: headersB });
    const list = await res.json();
    const leaked = Array.isArray(list) && list.some(t => t.id === txAId || t.shopId === SHOP_A);
    check('Shop B cannot see Shop A transactions in GET /transactions', !leaked, { countShopB: list.length, leaked });
  } catch (err) {
    check('Shop B cannot see Shop A transactions', false, { error: err.message });
  }

  // Test 5: Shop B listing expenses
  try {
    const res = await fetch(`${BASE_URL}/api/expenses`, { headers: headersB });
    const list = await res.json();
    const leaked = Array.isArray(list) && list.some(e => e.id === expAId || e.shopId === SHOP_A);
    check('Shop B cannot see Shop A expenses in GET /expenses', !leaked, { countShopB: list.length, leaked });
  } catch (err) {
    check('Shop B cannot see Shop A expenses', false, { error: err.message });
  }

  console.log('\n--- TESTING IF SHOP B CAN TAMPER/MODIFY SHOP A DATA ---\n');

  // Test 6: Shop B trying to update Shop A product
  try {
    const res = await fetch(`${BASE_URL}/api/products/${prodAId}`, {
      method: 'PUT',
      headers: headersB,
      body: JSON.stringify({ name: 'HACKED BY SHOP B', sellingPrice: 1 })
    });
    // Should return 404 because product doesn't exist in Shop B
    check('Shop B cannot modify Shop A product (returns 404)', res.status === 404, { status: res.status });

    // Verify Shop A product remains intact
    const verifyRes = await fetch(`${BASE_URL}/api/products`, { headers: headersA });
    const pList = await verifyRes.json();
    const original = pList.find(p => p.id === prodAId);
    check('Shop A product remains intact & unchanged', original && original.name === 'Shop A Confidential Rice 25kg' && original.sellingPrice === 1250, { currentName: original?.name, currentPrice: original?.sellingPrice });
  } catch (err) {
    check('Shop B update test', false, { error: err.message });
  }

  // Test 7: Shop B trying to delete Shop A product
  try {
    const res = await fetch(`${BASE_URL}/api/products/${prodAId}?permanent=true`, {
      method: 'DELETE',
      headers: headersB
    });
    // Verify Shop A still has the product
    const verifyRes = await fetch(`${BASE_URL}/api/products`, { headers: headersA });
    const pList = await verifyRes.json();
    const stillExists = pList.some(p => p.id === prodAId);
    check('Shop B cannot delete Shop A product', stillExists, { status: res.status, stillExists });
  } catch (err) {
    check('Shop B delete test', false, { error: err.message });
  }

  // Test 8: Shop B trying to delete Shop A bill
  try {
    const res = await fetch(`${BASE_URL}/api/transactions/${txAId}?permanent=true`, {
      method: 'DELETE',
      headers: headersB
    });
    // Verify Shop A transaction still exists
    const verifyRes = await fetch(`${BASE_URL}/api/transactions?all=true`, { headers: headersA });
    const tList = await verifyRes.json();
    const stillExists = tList.some(t => t.id === txAId);
    check('Shop B cannot delete Shop A transaction', stillExists, { status: res.status, stillExists });
  } catch (err) {
    check('Shop B delete tx test', false, { error: err.message });
  }

  // Test 9: Shop B querying Recycle Bin
  try {
    const res = await fetch(`${BASE_URL}/api/recycle-bin`, { headers: headersB });
    const bin = await res.json();
    const leaked = (bin.products || []).some(p => p.shopId === SHOP_A) ||
                   (bin.transactions || []).some(t => t.shopId === SHOP_A) ||
                   (bin.customers || []).some(c => c.shopId === SHOP_A);
    check('Shop B cannot see Shop A recycle bin items', !leaked, { leaked });
  } catch (err) {
    check('Shop B recycle bin isolation', false, { error: err.message });
  }

  // Test 10: Shop B reading shop profile
  try {
    // Create Shop B profile first
    await fetch(`${BASE_URL}/api/shops`, {
      method: 'PUT',
      headers: headersB,
      body: JSON.stringify({ name: 'Shop Beta Store', phone: '9111122223' })
    });

    const res = await fetch(`${BASE_URL}/api/shops`, { headers: headersB });
    const shop = await res.json();
    check('Shop B GET /shops only returns Shop B profile', shop?.shopId === SHOP_B && shop?.name === 'Shop Beta Store', { returnedShopId: shop?.shopId, name: shop?.name });
  } catch (err) {
    check('Shop B GET /shops isolation', false, { error: err.message });
  }

  // Cleanup Shop A test records
  try {
    await fetch(`${BASE_URL}/api/products/${prodAId}?permanent=true`, { method: 'DELETE', headers: headersA });
    await fetch(`${BASE_URL}/api/customers/${custAId}?permanent=true`, { method: 'DELETE', headers: headersA });
    await fetch(`${BASE_URL}/api/transactions/${txAId}?permanent=true`, { method: 'DELETE', headers: headersA });
    await fetch(`${BASE_URL}/api/expenses/${expAId}`, { method: 'DELETE', headers: headersA });
  } catch {}

  console.log('\n================================================================');
  const allPassed = results.every(r => r.passed);
  console.log(allPassed ? '🎉 ALL 14 ISOLATION CHECKS PASSED: ZERO DATA LEAKS!' : '⚠️ WARNING: SOME ISOLATION CHECKS FAILED');
  console.log('================================================================\n');
}

runIsolationAudit();
