// js/recommendation/user-vector.js

/**
 * User Vector Generator
 * Converts user profile data into a feature vector for matching
 * Compatible with Supabase pgvector and future AI embeddings
 */

export class UserVector {
    /**
     * Generate a complete user feature vector
     * @param {Object} user - User profile data
     * @returns {Object} Vector object with all features
     */
    static generate(user) {
        return {
            // Basic Info
            age: user.age || 25,
            gender: user.gender || 'prefer_not_to_say',
            country: user.country || '',
            city: user.city || '',
            latitude: user.latitude || 0,
            longitude: user.longitude || 0,
            
            // Fitness Profile
            workoutLevel: user.workoutLevel || 'intermediate', // beginner | intermediate | advanced | expert
            relationshipGoal: user.relationshipGoal || 'workout_partner', // workout_partner | friend | mentor | dating | marriage
            fitnessGoal: user.fitnessGoal || 'general_fitness', // weight_loss | bodybuilding | powerlifting | yoga | crossfit | running | strength | general_fitness
            workoutStyle: user.workoutStyle || 'mixed', // cardio | strength | flexibility | mixed | functional
            gymFrequency: user.gymFrequency || '3-4_times', // 1-2_times | 3-4_times | 5-6_times | daily
            personalityType: user.personalityType || 'ambivert', // introvert | extrovert | ambivert | analytical | creative | leader | supportive
            
            // Interests & Lifestyle
            interests: user.interests || [],
            hobbies: user.hobbies || [],
            languages: user.languages || ['english'],
            sports: user.sports || [],
            music: user.music || [],
            
            // Professional
            education: user.education || '',
            occupation: user.occupation || '',
            
            // Availability
            availability: user.availability || {
                morning: false,
                afternoon: false,
                evening: true,
                night: false,
                weekdays: true,
                weekends: false
            },
            
            // Activity Metrics
            activityScore: user.activityScore || 0,
            profileCompletion: user.profileCompletion || 0,
            
            // Dating Preferences (if applicable)
            datingPreferences: user.datingPreferences || {
                genderPreference: 'any',
                ageMin: 18,
                ageMax: 99,
                maxDistance: 50, // km
                relationshipType: 'long_term', // long_term | marriage | casual | friendship
                lifestyle: {
                    smoking: 'any',
                    drinking: 'any',
                    religion: 'any',
                    children: 'any',
                    pets: 'any'
                }
            },
            
            // Social
            mutualConnections: user.mutualConnections || [],
            verified: user.verified || false,
            isActive: user.isActive || false,
            lastActive: user.lastActive || new Date().toISOString(),
            
            // Raw vector for embedding (placeholder for pgvector)
            embedding: null // Will be populated by AI service
        };
    }
    
    /**
     * Convert vector to flat array for pgvector embedding
     * @param {Object} vector - User vector object
     * @returns {number[]} Flat array representation
     */
    static toArray(vector) {
        // Normalize and flatten for embedding
        return [
            vector.age / 100,
            this._encodeGender(vector.gender),
            this._encodeWorkoutLevel(vector.workoutLevel),
            this._encodeFitnessGoal(vector.fitnessGoal),
            this._encodePersonality(vector.personalityType),
            vector.latitude / 180,
            vector.longitude / 180,
            vector.activityScore / 100,
            vector.profileCompletion / 100,
            vector.verified ? 1 : 0,
            vector.isActive ? 1 : 0,
            ...this._encodeInterests(vector.interests),
            ...this._encodeSports(vector.sports)
        ];
    }
    
    // --- Helper Encoding Functions ---
    
    static _encodeGender(gender) {
        const map = { 'male': 0, 'female': 1, 'non_binary': 2, 'prefer_not_to_say': 3 };
        return map[gender] || 3;
    }
    
    static _encodeWorkoutLevel(level) {
        const map = { 'beginner': 0.25, 'intermediate': 0.5, 'advanced': 0.75, 'expert': 1.0 };
        return map[level] || 0.5;
    }
    
    static _encodeFitnessGoal(goal) {
        const map = {
            'weight_loss': 0, 'bodybuilding': 1, 'powerlifting': 2,
            'yoga': 3, 'crossfit': 4, 'running': 5,
            'strength': 6, 'general_fitness': 7
        };
        return map[goal] || 7;
    }
    
    static _encodePersonality(type) {
        const map = {
            'introvert': 0, 'extrovert': 1, 'ambivert': 2,
            'analytical': 3, 'creative': 4, 'leader': 5, 'supportive': 6
        };
        return map[type] || 2;
    }
    
    static _encodeInterests(interests) {
        // Encode top 10 interests
        const commonInterests = ['strength_training', 'cardio', 'yoga', 'pilates', 'crossfit',
            'bodybuilding', 'powerlifting', 'running', 'swimming', 'cycling',
            'hiking', 'climbing', 'dancing', 'boxing', 'martial_arts',
            'nutrition', 'meditation', 'wellness', 'health', 'fitness'];
        
        const encoded = new Array(20).fill(0);
        interests.forEach(interest => {
            const index = commonInterests.indexOf(interest);
            if (index !== -1 && index < 20) {
                encoded[index] = 1;
            }
        });
        return encoded;
    }
    
    static _encodeSports(sports) {
        // Encode top 10 sports
        const commonSports = ['basketball', 'football', 'tennis', 'soccer', 'volleyball',
            'baseball', 'golf', 'rugby', 'cricket', 'badminton'];
        
        const encoded = new Array(10).fill(0);
        sports.forEach(sport => {
            const index = commonSports.indexOf(sport);
            if (index !== -1 && index < 10) {
                encoded[index] = 1;
            }
        });
        return encoded;
    }
    
    /**
     * Calculate profile completion percentage
     * @param {Object} user - User profile
     * @returns {number} Completion percentage (0-100)
     */
    static calculateCompletion(user) {
        const fields = [
            'name', 'email', 'age', 'gender', 'location',
            'workoutLevel', 'fitnessGoal', 'workoutStyle',
            'interests', 'hobbies', 'availability'
        ];
        
        let completed = 0;
        fields.forEach(field => {
            if (user[field] && (Array.isArray(user[field]) ? user[field].length > 0 : true)) {
                completed++;
            }
        });
        
        return Math.round((completed / fields.length) * 100);
    }
}