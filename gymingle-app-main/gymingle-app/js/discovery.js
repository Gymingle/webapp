// js/recommendation/discovery.js

/**
 * Discovery Page Logic
 * Renders recommendation cards with match explanations
 */

import { RecommendationEngine } from './recommendations.js';
import { MatchScorer } from './scoring.js';

export class DiscoveryManager {
    
    constructor(user, candidates) {
        this.user = user;
        this.candidates = candidates;
        this.recommendations = {};
        this.currentView = 'workout_partners';
    }
    
    /**
     * Initialize discovery
     */
    init() {
        this.recommendations = RecommendationEngine.generateAll(this.user, this.candidates);
        return this;
    }
    
    /**
     * Get recommendations for a specific view
     */
    getView(viewType, limit = 12) {
        const key = this._mapViewType(viewType);
        const results = this.recommendations[key] || [];
        return results.slice(0, limit);
    }
    
    /**
     * Render recommendation card HTML
     */
    renderCard(recommendation) {
        const user = recommendation.user;
        const score = recommendation.matchScore?.score || 0;
        const breakdown = recommendation.matchScore?.breakdown || {};
        const explanation = recommendation.matchScore?.explanation || ['Potential match found.'];
        
        return `
            <div class="match-card" data-user-id="${user.id}">
                <div class="match-card-header">
                    <img class="match-avatar" src="${user.avatar || 'https://ui-avatars.com/api/?name=User&size=60'}" alt="${user.name}">
                    <div class="match-score">
                        <span class="score-number">${score}%</span>
                        <span class="score-label">Match</span>
                    </div>
                </div>
                
                <div class="match-card-body">
                    <h4 class="match-name">${user.name || 'User'}</h4>
                    <p class="match-handle">@${user.username || 'user'}</p>
                    
                    <div class="match-badges">
                        ${user.verified ? '<span class="badge verified">✓ Verified</span>' : ''}
                        ${user.isActive ? '<span class="badge active">● Active</span>' : ''}
                        <span class="badge distance">📍 ${recommendation.distance || 'N/A'} km</span>
                    </div>
                    
                    <div class="match-explanations">
                        ${explanation.map(text => `
                            <div class="match-explanation">
                                <span class="explanation-dot"></span>
                                <span>${text}</span>
                            </div>
                        `).join('')}
                    </div>
                    
                    <div class="match-strengths">
                        ${(breakdown.strongest || []).map(item => `
                            <span class="strength-tag">${item.name}: ${item.percentage}%</span>
                        `).join('')}
                    </div>
                </div>
                
                <div class="match-card-footer">
                    <button class="btn-connect" data-user-id="${user.id}">
                        <i class="fas fa-user-plus"></i> Connect
                    </button>
                    <button class="btn-message" data-user-id="${user.id}">
                        <i class="fas fa-comment"></i> Message
                    </button>
                </div>
            </div>
        `;
    }
    
    /**
     * Render view controls
     */
    renderControls() {
        const views = [
            { key: 'workoutPartners', label: 'Workout Partners' },
            { key: 'nearbyMembers', label: 'Nearby' },
            { key: 'suggestedFriends', label: 'Friends' },
            { key: 'trainers', label: 'Trainers' },
            { key: 'coaches', label: 'Coaches' },
            { key: 'athletes', label: 'Athletes' },
            { key: 'datingMatches', label: 'Dating' },
            { key: 'similarGoals', label: 'Similar Goals' },
            { key: 'sameGym', label: 'Same Gym' },
            { key: 'popular', label: 'Popular' },
            { key: 'newMembers', label: 'New' },
            { key: 'verified', label: 'Verified' },
            { key: 'recentlyActive', label: 'Active' }
        ];
        
        return `
            <div class="discovery-controls">
                ${views.map(view => `
                    <button class="view-btn ${this.currentView === view.key ? 'active' : ''}" 
                            data-view="${view.key}">
                        ${view.label}
                    </button>
                `).join('')}
            </div>
        `;
    }
    
    /**
     * Render filters
     */
    renderFilters() {
        return `
            <div class="discovery-filters">
                <select class="filter-select" id="filterDistance">
                    <option value="10">Within 10 km</option>
                    <option value="25">Within 25 km</option>
                    <option value="50" selected>Within 50 km</option>
                    <option value="100">Within 100 km</option>
                    <option value="0">Any distance</option>
                </select>
                
                <select class="filter-select" id="filterAge">
                    <option value="18-25">18-25</option>
                    <option value="25-35" selected>25-35</option>
                    <option value="35-45">35-45</option>
                    <option value="45-60">45-60</option>
                    <option value="0-100">Any age</option>
                </select>
                
                <select class="filter-select" id="filterWorkoutLevel">
                    <option value="beginner">Beginner</option>
                    <option value="intermediate" selected>Intermediate</option>
                    <option value="advanced">Advanced</option>
                    <option value="expert">Expert</option>
                    <option value="any">Any level</option>
                </select>
            </div>
        `;
    }
    
    /**
     * Map view type to recommendation key
     */
    _mapViewType(viewType) {
        const map = {
            'workout_partners': 'workoutPartners',
            'nearby': 'nearbyMembers',
            'friends': 'suggestedFriends',
            'trainers': 'trainers',
            'coaches': 'coaches',
            'athletes': 'athletes',
            'dating': 'datingMatches',
            'similar_goals': 'similarGoals',
            'same_gym': 'sameGym',
            'popular': 'popular',
            'new': 'newMembers',
            'verified': 'verified',
            'active': 'recentlyActive'
        };
        return map[viewType] || 'workoutPartners';
    }
    
    /**
     * Apply filters to recommendations
     */
    applyFilters(recommendations, filters = {}) {
        let filtered = [...recommendations];
        
        if (filters.maxDistance) {
            filtered = filtered.filter(r => (r.distance || 0) <= filters.maxDistance);
        }
        
        if (filters.ageRange) {
            const [min, max] = filters.ageRange.split('-').map(Number);
            filtered = filtered.filter(r => {
                const age = r.user.age || 0;
                return age >= min && age <= max;
            });
        }
        
        if (filters.workoutLevel) {
            filtered = filtered.filter(r => {
                const level = r.user.workoutLevel || 'intermediate';
                return level === filters.workoutLevel || filters.workoutLevel === 'any';
            });
        }
        
        return filtered;
    }
}