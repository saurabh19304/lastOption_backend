import { describe, expect, it } from 'vitest';
import type { unitWeightages } from '@/db/schema';
import { deriveUnitWeightagesFromQuestions } from '@/modules/catalog/catalog.service';

type UnitRow = typeof unitWeightages.$inferSelect;

function defaultUnits(): UnitRow[] {
  return [1, 2, 3, 4, 5].map((unitNumber) => ({
    id: `unit-${unitNumber}`,
    subjectId: 'subject-1',
    unitNumber,
    title: `Unit ${unitNumber}`,
    marksAsked: 0,
    weightPercent: 20,
    repeatPercent: 0,
    estStudyMinutes: 45,
    mstTag: unitNumber <= 2 ? 'MST-1' : unitNumber <= 4 ? 'MST-2' : 'End-Sem',
    syllabusTopics: [],
    highRepeatTopics: [],
  }));
}

describe('deriveUnitWeightagesFromQuestions', () => {
  it('returns honest zero weightage when no questions are mapped', () => {
    const result = deriveUnitWeightagesFromQuestions(defaultUnits(), []);

    expect(result.map((u) => u.marksAsked)).toEqual([0, 0, 0, 0, 0]);
    expect(result.map((u) => u.weightPercent)).toEqual([0, 0, 0, 0, 0]);
    expect(result.map((u) => u.repeatPercent)).toEqual([0, 0, 0, 0, 0]);
  });

  it('derives marks and 100% weight from a single mapped question', () => {
    const result = deriveUnitWeightagesFromQuestions(defaultUnits(), [
      { unitNumber: 1, marks: 14, askedCount: 1 },
    ]);

    expect(result.map((u) => u.marksAsked)).toEqual([14, 0, 0, 0, 0]);
    expect(result.map((u) => u.weightPercent)).toEqual([100, 0, 0, 0, 0]);
    expect(result.map((u) => u.repeatPercent)).toEqual([0, 0, 0, 0, 0]);
    expect(result[0]?.title).toBe('Unit 1');
  });

  it('uses largest-remainder rounding so weights always total 100', () => {
    // 1 mark in each of 3 units -> 33.33% each; largest remainder gives 34/33/33
    const result = deriveUnitWeightagesFromQuestions(defaultUnits(), [
      { unitNumber: 1, marks: 1, askedCount: 1 },
      { unitNumber: 3, marks: 1, askedCount: 1 },
      { unitNumber: 5, marks: 1, askedCount: 1 },
    ]);

    expect(result.map((u) => u.marksAsked)).toEqual([1, 0, 1, 0, 1]);
    expect(result.map((u) => u.weightPercent)).toEqual([34, 0, 33, 0, 33]);
    expect(result.reduce((sum, u) => sum + u.weightPercent, 0)).toBe(100);
  });

  it('derives repeat percentage from repeated question marks', () => {
    const result = deriveUnitWeightagesFromQuestions(defaultUnits(), [
      { unitNumber: 2, marks: 14, askedCount: 3 },
      { unitNumber: 2, marks: 7, askedCount: 1 },
      { unitNumber: 4, marks: 14, askedCount: 2 },
    ]);

    expect(result.map((u) => u.marksAsked)).toEqual([0, 21, 0, 14, 0]);
    expect(result.map((u) => u.weightPercent)).toEqual([0, 60, 0, 40, 0]);
    expect(result.map((u) => u.repeatPercent)).toEqual([0, 67, 0, 100, 0]);
  });

  it('preserves manually curated weightages untouched', () => {
    const manual = defaultUnits().map((u, index) => ({
      ...u,
      marksAsked: [28, 26, 20, 18, 18][index] ?? 0,
      weightPercent: [25, 24, 18, 16, 17][index] ?? 0,
      repeatPercent: [90, 88, 72, 70, 75][index] ?? 0,
    }));

    const result = deriveUnitWeightagesFromQuestions(manual, [
      { unitNumber: 1, marks: 14, askedCount: 1 },
    ]);

    expect(result).toEqual(manual);
  });
});
