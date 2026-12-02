const { classifyOverlaps, flagRelatedOverlaps } = require('../server_utilities/excel');

describe('classifyOverlaps', () => {
    test('two lessons with the exact same start/end are both "simultaneous"', () => {
        const lessons = [
            { startTime: '2024-09-01T17:00:00', endTime: '2024-09-01T18:00:00' },
            { startTime: '2024-09-01T17:00:00', endTime: '2024-09-01T18:00:00' }
        ];

        expect(classifyOverlaps(lessons)).toEqual(['simultaneous', 'simultaneous']);
    });

    test('a lesson fully contained inside a longer one: the short one is full, the long one is partial', () => {
        const lessons = [
            { startTime: '2024-09-01T17:00:00', endTime: '2024-09-01T19:00:00' }, // 2h
            { startTime: '2024-09-01T17:30:00', endTime: '2024-09-01T18:30:00' }  // 1h, fully inside the first
        ];

        expect(classifyOverlaps(lessons)).toEqual(['partial', 'full']);
    });

    test('no overlap at all returns null for every lesson', () => {
        const lessons = [
            { startTime: '2024-09-01T09:00:00', endTime: '2024-09-01T10:00:00' },
            { startTime: '2024-09-01T11:00:00', endTime: '2024-09-01T12:00:00' }
        ];

        expect(classifyOverlaps(lessons)).toEqual([null, null]);
    });

    test('a single lesson with nothing to compare against has no overlap', () => {
        const lessons = [{ startTime: '2024-09-01T09:00:00', endTime: '2024-09-01T10:00:00' }];

        expect(classifyOverlaps(lessons)).toEqual([null]);
    });

    test('an empty list returns an empty list', () => {
        expect(classifyOverlaps([])).toEqual([]);
    });

    test('a lesson fully covered by the union of two shorter non-overlapping-with-each-other lessons is full', () => {
        const lessons = [
            { startTime: '2024-09-01T17:00:00', endTime: '2024-09-01T19:00:00' }, // 2h
            { startTime: '2024-09-01T17:00:00', endTime: '2024-09-01T18:00:00' }, // covers first half
            { startTime: '2024-09-01T18:00:00', endTime: '2024-09-01T19:00:00' }  // covers second half
        ];

        expect(classifyOverlaps(lessons)).toEqual(['full', 'full', 'full']);
    });

    test('a zero-duration lesson is never classified as overlapping', () => {
        const lessons = [
            { startTime: '2024-09-01T17:00:00', endTime: '2024-09-01T17:00:00' },
            { startTime: '2024-09-01T16:00:00', endTime: '2024-09-01T18:00:00' }
        ];

        expect(classifyOverlaps(lessons)[0]).toBeNull();
    });

    test('an exact time match takes priority over a merely-full coverage classification', () => {
        const lessons = [
            { startTime: '2024-09-01T17:00:00', endTime: '2024-09-01T19:00:00' },  // A: 2h
            { startTime: '2024-09-01T17:30:00', endTime: '2024-09-01T18:30:00' },  // B: fully inside A, not exact
            { startTime: '2024-09-01T17:30:00', endTime: '2024-09-01T18:30:00' }   // C: exact duplicate of B
        ];

        expect(classifyOverlaps(lessons)).toEqual(['partial', 'simultaneous', 'simultaneous']);
    });
});

describe('flagRelatedOverlaps', () => {
    test('flags two lessons of the same student with different tutors at an overlapping time', () => {
        const lessons = [
            { studentId: 1, tutorId: 2, startTime: '2024-09-05T17:00:00', endTime: '2024-09-05T18:00:00' },
            { studentId: 1, tutorId: 3, startTime: '2024-09-05T17:00:00', endTime: '2024-09-05T18:00:00' }
        ];

        expect(flagRelatedOverlaps(lessons)).toEqual([true, true]);
    });

    test('flags two lessons of the same tutor with different students at an overlapping time', () => {
        const lessons = [
            { studentId: 1, tutorId: 2, startTime: '2024-09-05T17:00:00', endTime: '2024-09-05T19:00:00' },
            { studentId: 2, tutorId: 2, startTime: '2024-09-05T17:30:00', endTime: '2024-09-05T18:30:00' }
        ];

        expect(flagRelatedOverlaps(lessons)).toEqual([true, true]);
    });

    test('does not flag two unrelated lessons (different student AND different tutor) even at the same time', () => {
        const lessons = [
            { studentId: 1, tutorId: 2, startTime: '2024-09-05T17:00:00', endTime: '2024-09-05T18:00:00' },
            { studentId: 3, tutorId: 4, startTime: '2024-09-05T17:00:00', endTime: '2024-09-05T18:00:00' }
        ];

        expect(flagRelatedOverlaps(lessons)).toEqual([false, false]);
    });

    test('does not flag lessons of the same student/tutor that do not overlap in time', () => {
        const lessons = [
            { studentId: 1, tutorId: 2, startTime: '2024-09-05T09:00:00', endTime: '2024-09-05T10:00:00' },
            { studentId: 1, tutorId: 3, startTime: '2024-09-05T11:00:00', endTime: '2024-09-05T12:00:00' }
        ];

        expect(flagRelatedOverlaps(lessons)).toEqual([false, false]);
    });

    test('an empty list returns an empty list', () => {
        expect(flagRelatedOverlaps([])).toEqual([]);
    });
});
