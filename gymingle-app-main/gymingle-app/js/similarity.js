// js/recommendation/similarity.js

/**
 * Similarity Calculation Functions
 * Mathematical formulas for comparing user vectors
 */

export class SimilarityCalculator {
    
    /**
     * Calculate Cosine Similarity between two vectors
     * @param {number[]} A - First vector
     * @param {number[]} B - Second vector
     * @returns {number} Cosine similarity (0-1)
     */
    static cosineSimilarity(A, B) {
        if (!A?.length || !B?.length || A.length !== B.length) return 0;
        
        let dotProduct = 0;
        let normA = 0;
        let normB = 0;
        
        for (let i = 0; i < A.length; i++) {
            dotProduct += A[i] * B[i];
            normA += A[i] * A[i];
            normB += B[i] * B[i];
        }
        
        if (normA === 0 || normB === 0) return 0;
        return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
    }
    
    /**
     * Calculate Jaccard Similarity for sets
     * @param {Array} setA - First set
     * @param {Array} setB - Second set
     * @returns {number} Jaccard similarity (0-1)
     */
    static jaccardSimilarity(setA, setB) {
        if (!setA?.length || !setB?.length) return 0;
        
        const intersection = new Set(setA.filter(x => new Set(setB).has(x)));
        const union = new Set([...setA, ...setB]);
        
        return intersection.size / union.size;
    }
    
    /**
     * Calculate Euclidean Distance
     * @param {number[]} A - First vector
     * @param {number[]} B - Second vector
     * @returns {number} Distance
     */
    static euclideanDistance(A, B) {
        if (!A?.length || !B?.length || A.length !== B.length) return Infinity;
        
        let sum = 0;
        for (let i = 0; i < A.length; i++) {
            sum += (A[i] - B[i]) ** 2;
        }
        return Math.sqrt(sum);
    }
    
    /**
     * Calculate Distance Score (1 / (1 + distance))
     * @param {number} distance - Distance value
     * @returns {number} Score (0-1)
     */
    static distanceScore(distance) {
        return 1 / (1 + distance);
    }
    
    /**
     * Calculate Haversine Distance (km) between two coordinates
     * @param {number} lat1 - Latitude of point 1
     * @param {number} lon1 - Longitude of point 1
     * @param {number} lat2 - Latitude of point 2
     * @param {number} lon2 - Longitude of point 2
     * @returns {number} Distance in kilometers
     */
    static haversineDistance(lat1, lon1, lat2, lon2) {
        const R = 6371; // Earth's radius in km
        const dLat = this._toRad(lat2 - lat1);
        const dLon = this._toRad(lon2 - lon1);
        
        const a = Math.sin(dLat / 2) ** 2 +
                 Math.cos(this._toRad(lat1)) * Math.cos(this._toRad(lat2)) *
                 Math.sin(dLon / 2) ** 2;
                 
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }
    
    static _toRad(degrees) {
        return degrees * Math.PI / 180;
    }
    
    /**
     * Calculate Age Compatibility Score
     * @param {number} ageA - Age of person A
     * @param {number} ageB - Age of person B
     * @param {number} maxDiff - Maximum acceptable age difference (default: 20)
     * @returns {number} Score (0-1)
     */
    static ageScore(ageA, ageB, maxDiff = 20) {
        if (!ageA || !ageB) return 0.5;
        const diff = Math.abs(ageA - ageB);
        return Math.max(0, 1 - (diff / maxDiff));
    }
    
    /**
     * Calculate Schedule Similarity
     * @param {Object} scheduleA - Availability schedule of person A
     * @param {Object} scheduleB - Availability schedule of person B
     * @returns {number} Similarity (0-1)
     */
    static scheduleSimilarity(scheduleA, scheduleB) {
        if (!scheduleA || !scheduleB) return 0;
        
        const times = ['morning', 'afternoon', 'evening', 'night'];
        const days = ['weekdays', 'weekends'];
        
        let common = 0;
        let total = 0;
        
        times.forEach(time => {
            total++;
            if (scheduleA[time] && scheduleB[time]) common++;
        });
        
        days.forEach(day => {
            total++;
            if (scheduleA[day] && scheduleB[day]) common++;
        });
        
        return total > 0 ? common / total : 0;
    }
    
    /**
     * Calculate Interest Similarity using Cosine Similarity
     * @param {string[]} interestsA - Interests of person A
     * @param {string[]} interestsB - Interests of person B
     * @returns {number} Similarity (0-1)
     */
    static interestSimilarity(interestsA, interestsB) {
        // Use Jaccard for simple sets
        return this.jaccardSimilarity(interestsA, interestsB);
    }
    
    /**
     * Calculate Fitness Goal Similarity
     * @param {string} goalA - Fitness goal of person A
     * @param {string} goalB - Fitness goal of person B
     * @param {string[]} compatibleGoals - List of compatible goal pairs
     * @returns {number} Similarity (0-1)
     */
    static fitnessGoalSimilarity(goalA, goalB, compatibleGoals = []) {
        if (!goalA || !goalB) return 0;
        if (goalA === goalB) return 1.0;
        
        // Check if goals are compatible
        const pair = [goalA, goalB].sort().join('|');
        return compatibleGoals.includes(pair) ? 0.8 : 0.2;
    }
    
    /**
     * Calculate Personality Similarity
     * @param {string} typeA - Personality type of person A
     * @param {string} typeB - Personality type of person B
     * @param {Object} compatibilityMap - Map of compatible personalities
     * @returns {number} Similarity (0-1)
     */
    static personalitySimilarity(typeA, typeB, compatibilityMap = {}) {
        if (!typeA || !typeB) return 0.5;
        if (typeA === typeB) return 1.0;
        
        const key = [typeA, typeB].sort().join('|');
        return compatibilityMap[key] || 0.3;
    }
    
    /**
     * Calculate Workout Style Similarity
     * @param {string} styleA - Workout style of person A
     * @param {string} styleB - Workout style of person B
     * @returns {number} Similarity (0-1)
     */
    static workoutStyleSimilarity(styleA, styleB) {
        if (!styleA || !styleB) return 0;
        if (styleA === styleB) return 1.0;
        
        // Define compatible styles
        const compatible = {
            'cardio': ['functional', 'mixed'],
            'strength': ['functional', 'mixed'],
            'flexibility': ['yoga', 'pilates'],
            'mixed': ['cardio', 'strength', 'functional'],
            'functional': ['cardio', 'strength', 'mixed'],
            'yoga': ['flexibility', 'pilates'],
            'pilates': ['flexibility', 'yoga']
        };
        
        if (compatible[styleA]?.includes(styleB)) return 0.8;
        if (compatible[styleB]?.includes(styleA)) return 0.8;
        return 0.2;
    }
}