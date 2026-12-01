package com.tutorly.app.backend_api.service;

import com.tutorly.app.backend_api.entity.Lesson;
import com.tutorly.app.backend_api.repository.LessonRepository;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Service layer for Lesson entity business logic
 * 
 * Provides business logic and operations for lesson management.
 * Acts as an intermediary between the controller layer and repository layer.
 * Handles CRUD operations, lookups by tutor/student, and date range filtering.
 */
@Service
public class LessonService {
    
    @Autowired
    private LessonRepository lessonRepository;
    
    /**
     * Retrieve all lessons
     * 
     * @return List of all lessons in the system
     */
    public List<Lesson> getAllLessons() {
        return lessonRepository.findAll();
    }
    
    /**
     * Find a lesson by ID
     * 
     * @param id The lesson ID to search for
     * @return Optional containing the lesson if found, empty otherwise
     */
    public Optional<Lesson> getLessonById(Long id) {
        return lessonRepository.findById(id);
    }
    
    /**
     * Find all lessons conducted by a specific tutor
     * 
     * @param tutorId The ID of the tutor
     * @return List of lessons conducted by the specified tutor
     */
    public List<Lesson> getLessonsByTutor(Long tutorId) {
        return lessonRepository.findByTutor_Id(tutorId);
    }
    
    /**
     * Find all lessons attended by a specific student
     * 
     * @param studentId The ID of the student
     * @return List of lessons attended by the specified student
     */
    public List<Lesson> getLessonsByStudent(Long studentId) {
        return lessonRepository.findByStudent_Id(studentId);
    }
    
    /**
     * Find all lessons between a specific tutor and student
     * 
     * Returns the lesson history for a particular tutor-student pairing.
     * Useful for tracking progress and relationship history.
     * 
     * @param tutorId The ID of the tutor
     * @param studentId The ID of the student
     * @return List of lessons between the specified tutor and student
     */
    public List<Lesson> getLessonsByTutorAndStudent(Long tutorId, Long studentId) {
        return lessonRepository.findByTutor_IdAndStudent_Id(tutorId, studentId);
    }

    /**
     * Find all lessons drawn from a specific pack
     *
     * @param packId The ID of the pack
     * @return List of lessons linked to the specified pack
     */
    public List<Lesson> getLessonsByPack(Long packId) {
        return lessonRepository.findByPack_Id(packId);
    }

    /**
     * Find lessons for a student that aren't drawn from any pack, starting after a given time
     *
     * @param studentId The ID of the student
     * @param after Only lessons starting after this time are included
     * @return List of pack-less lessons for the student starting after the given time
     */
    public List<Lesson> getLessonsWithNoPackAfter(Long studentId, LocalDateTime after) {
        return lessonRepository.findByStudent_IdAndPackIsNullAndStartTimeAfter(studentId, after);
    }

    /**
     * Find lessons for a student that aren't drawn from any pack, starting at or after a given time
     *
     * @param studentId The ID of the student
     * @param start Only lessons starting at or after this time are included
     * @return List of pack-less lessons for the student starting at or after the given time
     */
    public List<Lesson> getLessonsWithNoPackFrom(Long studentId, LocalDateTime start) {
        return lessonRepository.findByStudent_IdAndPackIsNullAndStartTimeGreaterThanEqual(studentId, start);
    }

    /**
     * Find lessons within a specific date/time range
     * 
     * Useful for schedule views and reporting.
     * 
     * @param start The start of the date range
     * @param end The end of the date range
     * @return List of lessons within the specified range
     */
    public List<Lesson> getLessonsByDateRange(LocalDateTime start, LocalDateTime end) {
        return lessonRepository.findByStartTimeBetween(start, end);
    }
    
    /**
     * Save or update a lesson
     * 
     * Creates a new lesson if ID is null, updates existing lesson otherwise.
     * 
     * @param lesson The lesson entity to save
     * @return The saved lesson entity with generated ID (if new)
     */
    public Lesson saveLesson(Lesson lesson) {
        return lessonRepository.save(lesson);
    }
    
    /**
     * Delete a lesson by ID
     * 
     * @param id The ID of the lesson to delete
     */
    public void deleteLesson(Long id) {
        lessonRepository.deleteById(id);
    }

    /**
     * Check whether a lesson already exists for this exact tutor/student/time slot
     *
     * @param tutorId The ID of the tutor
     * @param studentId The ID of the student
     * @param startTime The lesson's start time
     * @param endTime The lesson's end time
     * @return true if a matching lesson already exists
     */
    public boolean isDuplicateLesson(Long tutorId, Long studentId, LocalDateTime startTime, LocalDateTime endTime) {
        return lessonRepository.existsByTutor_IdAndStudent_IdAndStartTimeAndEndTime(tutorId, studentId, startTime, endTime);
    }

    /**
     * Same duplicate check as {@link #isDuplicateLesson(Long, Long, LocalDateTime, LocalDateTime)},
     * but excluding one lesson by ID - used when updating a lesson so it doesn't collide with itself.
     *
     * @param tutorId The ID of the tutor
     * @param studentId The ID of the student
     * @param startTime The lesson's start time
     * @param endTime The lesson's end time
     * @param excludedLessonId The ID of the lesson being updated, excluded from the match
     * @return true if a matching lesson (other than excludedLessonId) already exists
     */
    public boolean isDuplicateLesson(Long tutorId, Long studentId, LocalDateTime startTime, LocalDateTime endTime, Long excludedLessonId) {
        return lessonRepository.existsByTutor_IdAndStudent_IdAndStartTimeAndEndTimeAndIdNot(tutorId, studentId, startTime, endTime, excludedLessonId);
    }
}
