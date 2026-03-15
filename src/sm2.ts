export interface SM2Result {
    interval: number;
    repetitions: number;
    easeFactor: number;
    nextReviewDate: Date;
}

export function calculateSM2(
    quality: 0 | 1 | 2 | 3 | 4 | 5,
    repetitions: number,
    easeFactor: number,
    interval: number
): SM2Result {
    const MIN_EASE_FACTOR = 1.3;
    
    let newRepetitions: number;
    let newInterval: number;
    
    if (quality < 3) {
        newRepetitions = 0;
        newInterval = 1;
    } else {
        newRepetitions = repetitions + 1;
        
        if (newRepetitions === 1) {
            newInterval = 1;
        } else if (newRepetitions === 2) {
            newInterval = 6;
        } else {
            newInterval = Math.round(interval * easeFactor);
        }
    }
    
    const newEaseFactor = Math.max(
        MIN_EASE_FACTOR,
        easeFactor + (0.1 - (5 - quality) * (0.08 + (5 - quality) * 0.02))
    );
    
    const nextReviewDate = new Date();
    nextReviewDate.setDate(nextReviewDate.getDate() + newInterval);
    
    return {
        interval: newInterval,
        repetitions: newRepetitions,
        easeFactor: newEaseFactor,
        nextReviewDate
    };
}

export function qualityFromAccuracy(accuracy: number): 0 | 1 | 2 | 3 | 4 | 5 {
    if (accuracy >= 95) {return 5;}
    if (accuracy >= 85) {return 4;}
    if (accuracy >= 75) {return 3;}
    if (accuracy >= 60) {return 2;}
    if (accuracy >= 40) {return 1;}
    return 0;
}
