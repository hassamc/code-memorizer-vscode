import * as assert from 'assert';
import { calculateSM2, qualityFromAccuracy } from '../sm2';

suite('SM2 Algorithm Tests', () => {
    test('qualityFromAccuracy returns correct values', () => {
        assert.strictEqual(qualityFromAccuracy(100), 5);
        assert.strictEqual(qualityFromAccuracy(95), 5);
        assert.strictEqual(qualityFromAccuracy(94), 4);
        assert.strictEqual(qualityFromAccuracy(85), 4);
        assert.strictEqual(qualityFromAccuracy(84), 3);
        assert.strictEqual(qualityFromAccuracy(75), 3);
        assert.strictEqual(qualityFromAccuracy(74), 2);
        assert.strictEqual(qualityFromAccuracy(60), 2);
        assert.strictEqual(qualityFromAccuracy(59), 1);
        assert.strictEqual(qualityFromAccuracy(40), 1);
        assert.strictEqual(qualityFromAccuracy(39), 0);
        assert.strictEqual(qualityFromAccuracy(0), 0);
    });

    test('calculateSM2 - first repetition with quality 5', () => {
        const result = calculateSM2(5, 0, 2.5, 0);
        assert.strictEqual(result.repetitions, 1);
        assert.strictEqual(result.interval, 1);
        assert.ok(result.easeFactor >= 2.5);
        assert.ok(result.nextReviewDate > new Date());
    });

    test('calculateSM2 - second repetition with quality 5', () => {
        const result = calculateSM2(5, 1, 2.5, 1);
        assert.strictEqual(result.repetitions, 2);
        assert.strictEqual(result.interval, 6);
    });

    test('calculateSM2 - third repetition with quality 5', () => {
        const result = calculateSM2(5, 2, 2.5, 6);
        assert.strictEqual(result.repetitions, 3);
        assert.strictEqual(result.interval, 15); // 6 * 2.5 = 15
    });

    test('calculateSM2 - quality < 3 resets repetitions', () => {
        const result = calculateSM2(2, 5, 2.5, 30);
        assert.strictEqual(result.repetitions, 0);
        assert.strictEqual(result.interval, 1);
    });

    test('calculateSM2 - ease factor has minimum of 1.3', () => {
        const result = calculateSM2(0, 0, 1.3, 0);
        assert.ok(result.easeFactor >= 1.3);
    });

    test('calculateSM2 - next review date is in the future', () => {
        const result = calculateSM2(5, 0, 2.5, 0);
        const tomorrow = new Date();
        tomorrow.setDate(tomorrow.getDate() + 1);
        assert.ok(result.nextReviewDate >= new Date());
    });
});
