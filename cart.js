(function (root, factory) {
    const cart = factory();
    if (typeof module === 'object' && module.exports) module.exports = cart;
    else root.StoreCart = cart;
}(typeof globalThis === 'object' ? globalThis : this, function () {
    const STORAGE_KEY = 'com-store-cart-v1';
    const LEGACY_STORAGE_KEY = 'com-checkout-cart';
    const MAX_QUANTITY = 99;
    const MAX_LINES = 50;
    const SIZES_BY_TYPE = {
        apparel: ['S', 'M', 'L', 'XL'],
        bottoms: ['30', '32', '34', '36'],
        outerwear: ['S', 'M', 'L', 'XL'],
        footwear: ['41', '42', '43', '44', '45'],
        accessory: ['One Size']
    };

    function productsIn(catalog) {
        return Array.isArray(catalog && catalog.categories)
            ? catalog.categories.flatMap(category => Array.isArray(category.products) ? category.products : [])
            : [];
    }

    function stockFor(product, size) {
        if (!Array.isArray(product.variants)) return null;
        const variant = product.variants.find(item => item.size === size);
        if (!variant) return 0;
        if (variant.quantity === null) return null;
        return Number.isSafeInteger(variant.quantity) && variant.quantity >= 0 ? variant.quantity : 0;
    }

    function normalize(items, catalog) {
        if (!Array.isArray(items)) throw new Error('Saved cart data is invalid.');
        const products = productsIn(catalog);
        const normalized = [];
        const lines = new Map();
        let removedCount = 0;
        let adjustedCount = 0;

        items.forEach(item => {
            if (!item || typeof item !== 'object') {
                removedCount++;
                return;
            }
            const product = item.productId !== undefined
                ? products.find(candidate => String(candidate.id) === String(item.productId))
                : products.find(candidate => candidate.name === item.name);
            const validSizes = product && SIZES_BY_TYPE[product.sizeType];
            const quantity = item.quantity === undefined ? 1 : item.quantity;
            const available = product && stockFor(product, item.size);
            if (!product || !validSizes || !validSizes.includes(item.size) ||
                !Number.isSafeInteger(quantity) || quantity < 1) {
                removedCount++;
                return;
            }
            if (available === 0) {
                removedCount++;
                return;
            }

            const key = `${product.id}\u0000${item.size}`;
            const existing = lines.get(key);
            if (existing) {
                if (existing.quantity + quantity > MAX_QUANTITY) removedCount++;
                existing.quantity = Math.min(MAX_QUANTITY, existing.quantity + quantity);
                return;
            }
            if (normalized.length >= MAX_LINES) {
                removedCount++;
                return;
            }
            const line = { productId: product.id, size: item.size, quantity: Math.min(MAX_QUANTITY, quantity) };
            if (line.quantity !== quantity) removedCount++;
            lines.set(key, line);
            normalized.push(line);
        });

        normalized.forEach(line => {
            const product = products.find(candidate => String(candidate.id) === String(line.productId));
            const available = stockFor(product, line.size);
            if (available !== null && line.quantity > available) {
                line.quantity = available;
                adjustedCount++;
            }
        });

        return { items: normalized, removedCount, adjustedCount };
    }

    function load(storage, legacyStorage, catalog) {
        const current = storage.getItem(STORAGE_KEY);
        const legacy = current === null ? legacyStorage.getItem(LEGACY_STORAGE_KEY) : null;
        const saved = current === null ? legacy : current;
        const result = normalize(saved === null ? [] : JSON.parse(saved), catalog);
        if (legacy !== null || result.removedCount || result.adjustedCount ||
            (current !== null && current !== JSON.stringify(result.items))) {
            storage.setItem(STORAGE_KEY, JSON.stringify(result.items));
            if (legacy !== null) legacyStorage.removeItem(LEGACY_STORAGE_KEY);
        }
        return result;
    }

    function save(storage, items) {
        storage.setItem(STORAGE_KEY, JSON.stringify(items));
    }

    function add(items, productId, size, catalog) {
        const result = normalize(items, catalog);
        const product = productsIn(catalog).find(candidate => String(candidate.id) === String(productId));
        if (!product || !SIZES_BY_TYPE[product.sizeType] || !SIZES_BY_TYPE[product.sizeType].includes(size)) {
            throw new Error('This product or size is no longer available.');
        }
        const available = stockFor(product, size);
        if (available === 0) throw new RangeError('This size is out of stock.');
        const line = result.items.find(item => String(item.productId) === String(product.id) && item.size === size);
        if (line) {
            if (available !== null && line.quantity >= available) {
                throw new RangeError(`Only ${available} of this size are available.`);
            }
            if (line.quantity >= MAX_QUANTITY) throw new RangeError(`You can add up to ${MAX_QUANTITY} of this item.`);
            return result.items.map(item => item === line ? { ...item, quantity: item.quantity + 1 } : item);
        }
        if (result.items.length >= MAX_LINES) throw new RangeError('Your cart has reached its item limit.');
        if (available !== null && available < 1) throw new RangeError('This size is out of stock.');
        return [...result.items, { productId: product.id, size, quantity: 1 }];
    }

    function setQuantity(items, productId, size, quantity, catalog) {
        if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > MAX_QUANTITY) {
            throw new RangeError(`Quantity must be between 1 and ${MAX_QUANTITY}.`);
        }
        const result = normalize(items, catalog);
        const line = result.items.find(item => String(item.productId) === String(productId) && item.size === size);
        if (!line) throw new Error('This cart item is no longer available.');
        const product = productsIn(catalog).find(candidate => String(candidate.id) === String(productId));
        const available = product && stockFor(product, size);
        if (available !== null && quantity > available) {
            throw new RangeError(`Only ${available} of this size are available.`);
        }
        return result.items.map(item => item === line ? { ...item, quantity } : item);
    }

    function remove(items, productId, size, catalog) {
        return normalize(items, catalog).items.filter(item =>
            String(item.productId) !== String(productId) || item.size !== size);
    }

    function count(items) {
        return items.reduce((total, item) => total + item.quantity, 0);
    }

    return {
        storageKey: STORAGE_KEY,
        legacyStorageKey: LEGACY_STORAGE_KEY,
        maxQuantity: MAX_QUANTITY,
        load,
        save,
        normalize,
        add,
        setQuantity,
        remove,
        count
    };
}));
