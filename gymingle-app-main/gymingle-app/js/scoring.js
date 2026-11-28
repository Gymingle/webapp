// js/recommendation/scoring.js

/**
 * Match Scoring Engine
 * Calculates overall compatibility score with weighted components
 */

import { SimilarityCalculator } from './similarity.js';
import { UserVector } from './user-vector.js';

export class MatchScorer {
    
    /**
     * Calculate overall match score between two users
     * @param {Object} userA - User A profile
     * @param {Object} userB - User B profile
     * @param {Object} weights - Weight configuration (optional)
     * @returns {Object} Match score with breakdown
     */
    static calculate(userA, userB, weights = null) {
        // Default weights
        const w = weights || this._defaultWeights();
        
        // Generate vectors
        const vectorA = UserVector.generate(userA);
        const vectorB = UserVector.generate(userB);
        
        // Calculate each component
        const components = {
            interestScore: this._interestScore(vectorA, vectorB),
            fitnessGoalScore: this._fitnessGoalScore(vectorA, vectorB),
            distanceScore: this._distanceScore(vectorA, vectorB),
            ageScore: this._ageScore(vectorA, vectorB),
            workoutScheduleScore: this._workoutScheduleScore(vectorA, vectorB),
            activityScore: this._activityScore(vectorA, vectorB),
            profileCompletion: this._profileCompletionScore(vectorA, vectorB),
            mutualConnections: this._mutualConnectionsScore(vectorA, vectorB),
            personalityScore: this._personalityScore(vectorA, vectorB),
            workoutStyleScore: this._workoutStyleScore(vectorA, vectorB)
        };
        
        // Calculate weighted sum
        let totalScore = 0;
        let totalWeight = 0;
        
        for (const [key, value] of Object.entries(components)) {
            const weight = w[key] || 0;
            totalScore += value * weight;
            totalWeight += weight;
        }
        
        const finalScore = totalWeight > 0 ? (totalScore / totalWeight) * 100 : 0;
        
        return {
            score: Math.round(finalScore),
            components: components,
            breakdown: this._generateBreakdown(components),
            explanation: this._generateExplanation(components, vectorA, vectorB)
        };
    }
    
    /**
     * Calculate match score for dating mode
     * @param {Object} userA - User A profile
     * @param {Object} userB - User B profile
     * @returns {Object} Dating match score
     */
    static calculateDatingMatch(userA, userB) {
        const baseScore = this.calculate(userA, userB);
        
        // Additional dating-specific components
        const datingComponents = {
            relationshipGoalScore: this._relationshipGoalScore(userA, userB),
            lifestyleScore: this._lifestyleScore(userA, userB),
            communicationScore: this._communicationScore(userA, userB)
        };
        
        // Combine with dating weights
        const weights = {
            ...this._defaultWeights(),
            relationshipGoalScore: 0.15,
            lifestyleScore: 0.10,
            communicationScore: 0.10
        };
        
        let totalScore = 0;
        let totalWeight = 0;
        
        const allComponents = { ...baseScore.components, ...datingComponents };
        
        for (const [key, value] of Object.entries(allComponents)) {
            const weight = weights[key] || 0;
            totalScore += value * weight;
            totalWeight += weight;
        }
        
        const finalScore = totalWeight > 0 ? (totalScore / totalWeight) * 100 : 0;
        
        return {
            score: Math.round(finalScore),
            components: allComponents,
            isDatingMatch: true,
            explanation: this._generateDatingExplanation(allComponents, userA, userB)
        };
    }
    
    // --- Component Score Calculations ---
    
    static _interestScore(vectorA, vectorB) {
        const interestsA = vectorA.interests || [];
        const interestsB = vectorB.interests || [];
        return SimilarityCalculator.interestSimilarity(interestsA, interestsB);
    }
    
    static _fitnessGoalScore(vectorA, vectorB) {
        const goalA = vectorA.fitnessGoal || '';
        const goalB = vectorB.fitnessGoal || '';
        return SimilarityCalculator.fitnessGoalSimilarity(goalA, goalB, [
            'bodybuilding|powerlifting',
            'strength|bodybuilding',
            'yoga|flexibility',
            'running|cardio',
            'crossfit|functional',
            'weight_loss|general_fitness'
        ]);
    }
    
    static _distanceScore(vectorA, vectorB) {
        if (!vectorA.latitude || !vectorB.latitude) return 0.5;
        
        const distance = SimilarityCalculator.haversineDistance(
            vectorA.latitude, vectorA.longitude,
            vectorB.latitude, vectorB.longitude
        );
        
        // Score: 100% at 0km, 0% at 100km
        return Math.max(0, 1 - (distance / 100));
    }
    
    static _ageScore(vectorA, vectorB) {
        return SimilarityCalculator.ageScore(vectorA.age, vectorB.age);
    }
    
    static _workoutScheduleScore(vectorA, vectorB) {
        return SimilarityCalculator.scheduleSimilarity(
            vectorA.availability || {},
            vectorB.availability || {}
        );
    }
    
    static _activityScore(vectorA, vectorB) {
        const avgActivity = (vectorA.activityScore + vectorB.activityScore) / 2;
        return Math.min(1, avgActivity / 100);
    }
    
    static _profileCompletionScore(vectorA, vectorB) {
        const avgCompletion = (vectorA.profileCompletion + vectorB.profileCompletion) / 2;
        return avgCompletion / 100;
    }
    
    static _mutualConnectionsScore(vectorA, vectorB) {
        const connectionsA = vectorA.mutualConnections || [];
        const connectionsB = vectorB.mutualConnections || [];
        const mutual = connectionsA.filter(id => connectionsB.includes(id));
        const max = Math.max(connectionsA.length, connectionsB.length);
        return max > 0 ? mutual.length / max : 0;
    }
    
    static _personalityScore(vectorA, vectorB) {
        return SimilarityCalculator.personalitySimilarity(
            vectorA.personalityType,
            vectorB.personalityType,
            {
                'extrovert|extrovert': 1.0,
                'introvert|introvert': 1.0,
                'extrovert|ambivert': 0.8,
                'introvert|ambivert': 0.8,
                'analytical|creative': 0.6,
                'leader|supportive': 0.7
            }
        );
    }
    
    static _workoutStyleScore(vectorA, vectorB) {
        return SimilarityCalculator.workoutStyleSimilarity(
            vectorA.workoutStyle,
            vectorB.workoutStyle
        );
    }
    
    static _relationshipGoalScore(userA, userB) {
        const goalA = userA.relationshipGoal || '';
        const goalB = userB.relationshipGoal || '';
        if (!goalA || !goalB) return 0.5;
        
        const compatible = {
            'workout_partner': ['workout_partner', 'friend'],
            'friend': ['workout_partner', 'friend', 'dating'],
            'mentor': ['mentor', 'friend'],
            'dating': ['dating', 'marriage', 'friend'],
            'marriage': ['marriage', 'dating']
        };
        
        return compatible[goalA]?.includes(goalB) ? 1.0 : 0.2;
    }
    
    static _lifestyleScore(userA, userB) {
        const prefA = userA.datingPreferences?.lifestyle || {};
        const prefB = userB.datingPreferences?.lifestyle || {};
        
        let score = 0;
        let total = 0;
        
        ['smoking', 'drinking', 'religion', 'children', 'pets'].forEach(field => {
            total++;
            if (prefA[field] === prefB[field] || prefA[field] === 'any' || prefB[field] === 'any') {
                score++;
            }
        });
        
        return total > 0 ? score / total : 0.5;
    }
    
    static _communicationScore(userA, userB) {
        // Based on message frequency, response time, etc.
        // Placeholder - would use real metrics
        const avgActivity = (userA.activityScore || 0 + userB.activityScore || 0) / 2;
        return Math.min(1, avgActivity / 100);
    }
    
    // --- Helpers ---
    
    static _defaultWeights() {
        return {
            interestScore: 0.25,
            fitnessGoalScore: 0.20,
            distanceScore: 0.15,
            ageScore: 0.10,
            workoutScheduleScore: 0.10,
            activityScore: 0.05,
            profileCompletion: 0.05,
            mutualConnections: 0.05,
            personalityScore: 0.05,
            workoutStyleScore: 0.05
        };
    }
    
    static _generateBreakdown(components) {
        const sorted = Object.entries(components)
            .sort((a, b) => b[1] - a[1])
            .map(([key, value]) => ({
                name: key.replace(/([A-Z])/g, ' $1').trim(),
                score: Math.round(value * 100),
                percentage: Math.round(value * 100)
            }));
        
        return {
            strongest: sorted.slice(0, 3),
            weakest: sorted.slice(-3)
        };
    }
    
    static _generateExplanation(components, vectorA, vectorB) {
        const explanations = [];
        
        if (components.interestScore > 0.7) {
            explanations.push('You share many common interests.');
        }
        if (components.fitnessGoalScore > 0.7) {
            explanations.push('You have similar fitness goals.');
        }
        if (components.distanceScore > 0.8) {
            explanations.push('You live close to each other.');
        }
        if (components.workoutScheduleScore > 0.7) {
            explanations.push('You prefer the same workout times.');
        }
        if (components.mutualConnections > 0.3) {
            explanations.push('You have mutual connections.');
        }
        if (components.workoutStyleScore > 0.7) {
            explanations.push('You share similar workout styles.');
        }
        
        return explanations.length > 0 ? explanations : ['Potential match based on shared interests.'];
    }
    
    static _generateDatingExplanation(components, userA, userB) {
        const explanations = [];
        
        if (components.relationshipGoalScore > 0.8) {
            explanations.push('You share similar relationship goals.');
        }
        if (components.lifestyleScore > 0.7) {
            explanations.push('Your lifestyles are compatible.');
        }
        if (components.communicationScore > 0.7) {
            explanations.push('You have strong communication compatibility.');
        }
        
        return explanations.length > 0 ? explanations : ['Potential dating match found.'];
    }
}