// js/recommendation/recommendations.js

/**
 * Recommendation Engine
 * Generates user recommendations with ranking and filtering
 */

import { MatchScorer } from './scoring.js';
import { UserVector } from './user-vector.js';

export class RecommendationEngine {
    
    /**
     * Generate all recommendations for a user
     * @param {Object} user - Current user
     * @param {Object[]} candidates - List of candidate users
     * @param {Object} filters - Filter options
     * @returns {Object} Categorized recommendations
     */
    static generateAll(user, candidates, filters = {}) {
        return {
            workoutPartners: this.recommendWorkoutPartners(user, candidates, filters),
            nearbyMembers: this.recommendNearby(user, candidates, filters),
            suggestedFriends: this.recommendFriends(user, candidates, filters),
            trainers: this.recommendTrainers(user, candidates, filters),
            coaches: this.recommendCoaches(user, candidates, filters),
            athletes: this.recommendAthletes(user, candidates, filters),
            datingMatches: this.recommendDating(user, candidates, filters),
            similarGoals: this.recommendSimilarGoals(user, candidates, filters),
            sameGym: this.recommendSameGym(user, candidates, filters),
            popular: this.getPopular(candidates, filters),
            newMembers: this.getNewMembers(candidates, filters),
            verified: this.getVerified(candidates, filters),
            recentlyActive: this.getRecentlyActive(candidates, filters)
        };
    }
    
    /**
     * Recommend Workout Partners
     */
    static recommendWorkoutPartners(user, candidates, filters = {}) {
        return this._recommendWithScore(user, candidates, filters, {
            minWorkoutLevel: filters.minWorkoutLevel || 'beginner',
            maxDistance: filters.maxDistance || 50,
            relationshipTypes: ['workout_partner', 'friend']
        });
    }
    
    /**
     * Recommend Nearby Members
     */
    static recommendNearby(user, candidates, filters = {}) {
        const limit = filters.limit || 10;
        const maxDistance = filters.maxDistance || 30;
        
        const scored = candidates.map(candidate => {
            const score = MatchScorer.calculate(user, candidate);
            const distance = this._calculateDistance(user, candidate);
            return { ...candidate, matchScore: score, distance };
        });
        
        return scored
            .filter(c => c.distance <= maxDistance)
            .sort((a, b) => a.matchScore.score - b.matchScore.score)
            .slice(0, limit)
            .map(c => ({
                user: c,
                matchScore: c.matchScore,
                distance: Math.round(c.distance),
                type: 'nearby'
            }));
    }
    
    /**
     * Recommend Friends
     */
    static recommendFriends(user, candidates, filters = {}) {
        return this._recommendWithScore(user, candidates, filters, {
            relationshipTypes: ['friend', 'workout_partner'],
            minMutualConnections: filters.minMutualConnections || 1
        });
    }
    
    /**
     * Recommend Trainers
     */
    static recommendTrainers(user, candidates, filters = {}) {
        return this._recommendWithScore(user, candidates, filters, {
            relationshipTypes: ['mentor'],
            minWorkoutLevel: 'advanced',
            isTrainer: true
        });
    }
    
    /**
     * Recommend Coaches
     */
    static recommendCoaches(user, candidates, filters = {}) {
        return this._recommendWithScore(user, candidates, filters, {
            relationshipTypes: ['mentor'],
            isCoach: true
        });
    }
    
    /**
     * Recommend Athletes
     */
    static recommendAthletes(user, candidates, filters = {}) {
        return this._recommendWithScore(user, candidates, filters, {
            minWorkoutLevel: 'advanced',
            isAthlete: true
        });
    }
    
    /**
     * Recommend Dating Matches
     */
    static recommendDating(user, candidates, filters = {}) {
        const limit = filters.limit || 10;
        
        const scored = candidates.map(candidate => {
            const score = MatchScorer.calculateDatingMatch(user, candidate);
            const distance = this._calculateDistance(user, candidate);
            return { ...candidate, matchScore: score, distance };
        });
        
        return scored
            .filter(c => c.matchScore.score > 40)
            .sort((a, b) => b.matchScore.score - a.matchScore.score)
            .slice(0, limit)
            .map(c => ({
                user: c,
                matchScore: c.matchScore,
                distance: Math.round(c.distance),
                type: 'dating'
            }));
    }
    
    /**
     * Recommend People With Similar Goals
     */
    static recommendSimilarGoals(user, candidates, filters = {}) {
        const limit = filters.limit || 10;
        const goal = user.fitnessGoal || 'general_fitness';
        
        const scored = candidates
            .filter(c => c.fitnessGoal === goal || c.fitnessGoal === user.fitnessGoal)
            .map(candidate => {
                const score = MatchScorer.calculate(user, candidate);
                return { ...candidate, matchScore: score };
            });
        
        return scored
            .sort((a, b) => a.matchScore.score - b.matchScore.score)
            .slice(0, limit)
            .map(c => ({
                user: c,
                matchScore: c.matchScore,
                type: 'similar_goals',
                reason: `Both focused on ${goal}`
            }));
    }
    
    /**
     * Recommend People From Same Gym
     */
    static recommendSameGym(user, candidates, filters = {}) {
        const limit = filters.limit || 10;
        const gym = user.gym || '';
        
        if (!gym) return [];
        
        return candidates
            .filter(c => c.gym === gym && c.id !== user.id)
            .slice(0, limit)
            .map(c => ({
                user: c,
                matchScore: MatchScorer.calculate(user, c),
                type: 'same_gym',
                reason: 'You both go to the same gym'
            }));
    }
    
    /**
     * Get Popular Members
     */
    static getPopular(candidates, filters = {}) {
        const limit = filters.limit || 10;
        const minActivity = filters.minActivity || 50;
        
        return candidates
            .filter(c => (c.activityScore || 0) > minActivity)
            .sort((a, b) => (b.activityScore || 0) - (a.activityScore || 0))
            .slice(0, limit)
            .map(c => ({
                user: c,
                type: 'popular',
                reason: 'Popular member in the community'
            }));
    }
    
    /**
     * Get New Members
     */
    static getNewMembers(candidates, filters = {}) {
        const limit = filters.limit || 10;
        const days = filters.days || 7;
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - days);
        
        return candidates
            .filter(c => new Date(c.createdAt) > cutoff)
            .slice(0, limit)
            .map(c => ({
                user: c,
                type: 'new_member',
                reason: `Joined within the last ${days} days`
            }));
    }
    
    /**
     * Get Verified Members
     */
    static getVerified(candidates, filters = {}) {
        const limit = filters.limit || 10;
        
        return candidates
            .filter(c => c.verified === true)
            .slice(0, limit)
            .map(c => ({
                user: c,
                type: 'verified',
                reason: 'Verified member'
            }));
    }
    
    /**
     * Get Recently Active Members
     */
    static getRecentlyActive(candidates, filters = {}) {
        const limit = filters.limit || 10;
        const hours = filters.hours || 24;
        const cutoff = new Date();
        cutoff.setHours(cutoff.getHours() - hours);
        
        return candidates
            .filter(c => new Date(c.lastActive) > cutoff)
            .slice(0, limit)
            .map(c => ({
                user: c,
                type: 'recently_active',
                reason: `Active within the last ${hours} hours`
            }));
    }
    
    // --- Private Helpers ---
    
    static _recommendWithScore(user, candidates, filters, options = {}) {
        const limit = filters.limit || 10;
        const minScore = filters.minScore || 30;
        
        const scored = candidates.map(candidate => {
            const score = MatchScorer.calculate(user, candidate);
            const distance = this._calculateDistance(user, candidate);
            return { ...candidate, matchScore: score, distance };
        });
        
        return scored
            .filter(c => {
                // Filter by relationship type
                if (options.relationshipTypes && options.relationshipTypes.length) {
                    const rel = c.relationshipGoal || '';
                    if (!options.relationshipTypes.includes(rel)) return false;
                }
                
                // Filter by workout level
                if (options.minWorkoutLevel && c.workoutLevel) {
                    const levels = ['beginner', 'intermediate', 'advanced', 'expert'];
                    const minIdx = levels.indexOf(options.minWorkoutLevel);
                    const userIdx = levels.indexOf(c.workoutLevel);
                    if (userIdx < minIdx) return false;
                }
                
                // Filter by trainer/coach/athlete flags
                if (options.isTrainer && !c.isTrainer) return false;
                if (options.isCoach && !c.isCoach) return false;
                if (options.isAthlete && !c.isAthlete) return false;
                
                // Filter by mutual connections
                if (options.minMutualConnections) {
                    const mutual = (user.mutualConnections || [])
                        .filter(id => (c.mutualConnections || []).includes(id));
                    if (mutual.length < options.minMutualConnections) return false;
                }
                
                return c.matchScore.score > minScore;
            })
            .sort((a, b) => b.matchScore.score - a.matchScore.score)
            .slice(0, limit)
            .map(c => ({
                user: c,
                matchScore: c.matchScore,
                distance: Math.round(c.distance),
                type: 'recommended'
            }));
    }
    
    static _calculateDistance(userA, userB) {
        if (!userA.latitude || !userB.latitude) return 999;
        
        return SimilarityCalculator.haversineDistance(
            userA.latitude, userA.longitude,
            userB.latitude, userB.longitude
        );
    }
}