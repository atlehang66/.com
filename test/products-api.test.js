const test = require('node:test');
const assert = require('node:assert/strict');

const productRows = [
    {
        categoryId: 1,
        categorySlug: 'tops',
        categoryName: 'Tops',
        categoryTagline: 'Everyday essentials',
        productId: 10,
        productName: 'Tee',
        price: '18.00',
        description: 'A cotton tee.',
        image: 'images/tee.jpg',
        sizeType: 'apparel',
        brandId: null,
        brandName: null,
        variantSize: 'M',
        variantQuantity: 2
    },
    {
        categoryId: 1,
        categorySlug: 'tops',
        categoryName: 'Tops',
        categoryTagline: 'Everyday essentials',
        productId: 10,
        productName: 'Tee',
        price: '18.00',
        description: 'A cotton tee.',
        image: 'images/tee.jpg',
        sizeType: 'apparel',
        brandId: null,
        brandName: null,
        variantSize: 'L',
        variantQuantity: null
    }
];

const dbPath = require.resolve('../server/db');
require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
        execute: async query => query.includes('brand_sections_enabled')
            ? [[{ brand_sections_enabled: 0 }], []]
            : [productRows, []]
    }
};

const app = require('../server/app');
let server;
let origin;

test.before(async () => {
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve, reject) => {
        server.once('listening', resolve);
        server.once('error', reject);
    });
    origin = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
    if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
});

test('public product catalog groups inventory quantities by variant', async () => {
    const response = await fetch(`${origin}/api/products`);
    assert.equal(response.status, 200);
    const catalog = await response.json();

    assert.equal(catalog.categories[0].products.length, 1);
    assert.deepEqual(catalog.categories[0].products[0].variants, [
        { size: 'M', quantity: 2 },
        { size: 'L', quantity: null }
    ]);
});
