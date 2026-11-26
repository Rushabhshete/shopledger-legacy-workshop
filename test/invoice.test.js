var test = require('node:test');
var assert = require('node:assert/strict');
var pricing = require('../lib/pricing');
var invoice = require('../lib/invoice');
var reports = require('../lib/reports');

function checkout(items, coupon) {
  var billed = pricing.computeTotals(items, coupon);
  var order = {
    id: 1,
    items: items,
    coupon: coupon,
    subtotal: billed.subtotal,
    discount: billed.discount,
    tax: billed.tax,
    total: billed.total
  };
  return { billed: billed, order: order, printed: invoice.computeInvoiceFigures(order) };
}

function amounts(figures) {
  return {
    discount: figures.discount, tax: figures.tax, cgst: figures.cgst,
    sgst: figures.sgst, total: figures.total
  };
}

test('An undiscounted 18% item agrees at checkout and on the invoice', function () {
  var sale = checkout([{ hsn: '0902', price: 100, qty: 2 }], '');
  var expected = { discount: 0, tax: 36, cgst: 18, sgst: 18, total: 236 };
  assert.deepEqual(amounts(sale.billed), expected);
  assert.deepEqual(amounts(sale.printed), expected);
});

test('Invoice uses the billed HSN rate for each line', function () {
  var sale = checkout([
    { name: 'Rice', hsn: '1006', price: 100, qty: 2 },
    { name: 'Ghee', hsn: '0405', price: 100, qty: 1 }
  ], '');
  assert.deepEqual(sale.billed.lines.map(line => [line.gstPercent, line.tax]), [[5, 10], [12, 12]]);
  assert.deepEqual(sale.printed.rows.map(row => [row.gstPercent, row.lineTax]), [[5, 10], [12, 12]]);
  assert.deepEqual(amounts(sale.billed), { discount: 0, tax: 22, cgst: 11, sgst: 11, total: 322 });
  assert.deepEqual(amounts(sale.printed), amounts(sale.billed));
  var html = invoice.render(sale.order);
  assert.match(html, /Invoice Total<\/td><td class="r">₹322\.00/);
  assert.doesNotMatch(html, /Accountant Reconciliation Notice/);
});

test('Invoice caps SAVE10 at the billed discount', function () {
  var sale = checkout([{ hsn: '0902', price: 1000, qty: 2 }], 'SAVE10');
  assert.deepEqual(amounts(sale.billed), { discount: 150, tax: 333, cgst: 166.5, sgst: 166.5, total: 2183 });
  assert.deepEqual(amounts(sale.printed), amounts(sale.billed));
});

test('Invoice applies FLAT50 before GST', function () {
  var sale = checkout([{ hsn: '0902', price: 300, qty: 1 }], 'FLAT50');
  assert.deepEqual(amounts(sale.billed), { discount: 50, tax: 45, cgst: 22.5, sgst: 22.5, total: 295 });
  assert.deepEqual(amounts(sale.printed), amounts(sale.billed));
});

test('Reconciliation matches both tax and total on a discounted sale', function () {
  var sale = checkout([{ hsn: '0902', price: 500, qty: 1 }], 'SAVE10');
  assert.deepEqual(amounts(sale.billed), { discount: 50, tax: 81, cgst: 40.5, sgst: 40.5, total: 531 });
  assert.deepEqual(amounts(sale.printed), amounts(sale.billed));
  assert.equal(reports.getGstReconciliation({ orders: [sale.order] }).mismatchCount, 0);
  assert.doesNotMatch(invoice.render(sale.order), /Accountant Reconciliation Notice/);
});

test('Invoice sums the individually rounded line taxes', function () {
  var sale = checkout([
    { hsn: '0902', price: 1.03, qty: 1 },
    { hsn: '0902', price: 1.03, qty: 1 }
  ], '');
  assert.deepEqual(sale.printed.rows.map(row => row.lineTax), [0.19, 0.19]);
  assert.deepEqual(amounts(sale.billed), { discount: 0, tax: 0.38, cgst: 0.19, sgst: 0.19, total: 2.44 });
  assert.deepEqual(amounts(sale.printed), amounts(sale.billed));
});

test('Printed rice invoice matches the SAVE10 sale at the billing desk', function () {
  var sale = checkout([{ hsn: '1006', price: 640, qty: 1 }], 'SAVE10');
  var billed = { discount: 64, tax: 28.8, cgst: 14.4, sgst: 14.4, total: 604.8 };
  assert.deepEqual(amounts(sale.billed), billed);
  assert.deepEqual(amounts(sale.printed), billed);
});
