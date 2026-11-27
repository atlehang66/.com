const test = require('node:test');
const assert = require('node:assert/strict');
const cart = require('../cart');

const catalog = {
    categories: [{
        products: [
            { id: 1, name: 'Tee', price: 18, sizeType: 'apparel' },
            { id: 2, name: 'Shoes', price: 64, sizeType: 'footwear' }
        ]
    }]
};

function memoryStorage(initial = {}) {
    const values = new Map(Object.entries(initial));
    return {
        getItem: key => values.has(key) ? values.get(key) : null,
        setItem: (key, value) => values.set(key, String(value)),
        removeItem: key => values.delete(key),
        values
    };
}

test('cart lines merge by product and size without retaining saved prices', () => {
    const result = cart.normalize([
        { productId: 1, name: 'Old name', price: '0.01', size: 'M' },
        { productId: 1, name: 'Tee', price: '999', size: 'M', quantity: 2 }
    ], catalog);

    assert.deepEqual(result, {
        items: [{ productId: 1, size: 'M', quantity: 3 }],
        removedCount: 0,
        adjustedCount: 0
    });
});

test('adding, changing, and removing quantities enforce cart limits', () => {
    const first = cart.add([], 1, 'M', catalog);
    const second = cart.add(first, 1, 'M', catalog);
    assert.deepEqual(second, [{ productId: 1, size: 'M', quantity: 2 }]);
    assert.deepEqual(cart.setQuantity(second, 1, 'M', 5, catalog), [
        { productId: 1, size: 'M', quantity: 5 }
    ]);
    assert.throws(() => cart.setQuantity(second, 1, 'M', 100, catalog), /between 1 and 99/);
    assert.deepEqual(cart.remove(second, 1, 'M', catalog), []);
});

test('legacy tab storage migrates to persistent canonical cart data', () => {
    const persistent = memoryStorage();
    const tab = memoryStorage({
        [cart.legacyStorageKey]: JSON.stringify([
            { productId: 1, name: 'Tee', price: '1', size: 'L' }
        ])
    });

    const result = cart.load(persistent, tab, catalog);

    assert.deepEqual(result.items, [{ productId: 1, size: 'L', quantity: 1 }]);
    assert.equal(JSON.parse(persistent.getItem(cart.storageKey))[0].price, undefined);
    assert.equal(tab.getItem(cart.legacyStorageKey), null);
});

test('stale products and unsupported sizes are removed during validation', () => {
    assert.deepEqual(cart.normalize([
        { productId: 999, size: 'M', quantity: 1 },
        { productId: 1, size: 'XXL', quantity: 1 },
        { productId: 2, size: '43', quantity: 1 }
    ], catalog), {
        items: [{ productId: 2, size: '43', quantity: 1 }],
        removedCount: 2,
        adjustedCount: 0
    });
});

test('tracked stock blocks sold-out sizes and caps saved quantities to available stock', () => {
    const trackedCatalog = {
        categories: [{
            products: [{
                id: 1,
                name: 'Tee',
                price: 18,
                sizeType: 'apparel',
                variants: [
                    { size: 'M', quantity: 2 },
                    { size: 'L', quantity: 0 }
                ]
            }]
        }]
    };

    assert.deepEqual(cart.normalize([
        { productId: 1, size: 'M', quantity: 5 },
        { productId: 1, size: 'L', quantity: 1 }
    ], trackedCatalog), {
        items: [{ productId: 1, size: 'M', quantity: 2 }],
        removedCount: 1,
        adjustedCount: 1
    });
    assert.throws(() => cart.add([], 1, 'L', trackedCatalog), /out of stock/);
    assert.throws(() => cart.add([
        { productId: 1, size: 'M', quantity: 2 }
    ], 1, 'M', trackedCatalog), /Only 2/);
    assert.throws(() => cart.setQuantity([
        { productId: 1, size: 'M', quantity: 1 }
    ], 1, 'M', 3, trackedCatalog), /Only 2/);
});
