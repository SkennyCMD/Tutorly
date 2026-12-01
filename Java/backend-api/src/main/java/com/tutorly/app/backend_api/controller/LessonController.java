package com.tutorly.app.backend_api.controller;

import com.tutorly.app.backend_api.dto.LessonCreateDTO;
import com.tutorly.app.backend_api.entity.Lesson;
import com.tutorly.app.backend_api.entity.Pack;
import com.tutorly.app.backend_api.entity.Student;
import com.tutorly.app.backend_api.entity.User;
import com.tutorly.app.backend_api.service.LessonService;
import com.tutorly.app.backend_api.service.PackService;
import com.tutorly.app.backend_api.service.StudentService;
import com.tutorly.app.backend_api.service.UserService;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import lombok.extern.slf4j.Slf4j;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * REST Controller for Lesson entity operations
 * 
 * Manages tutoring lessons in the system, including scheduling and tracking.
 * Lessons represent actual tutoring sessions between tutors and students.
 * All endpoints require API key authentication.
 * 
 * Base URL: /api/lessons
 */
@RestController
@RequestMapping("/api/lessons")
@CrossOrigin(origins = "*")
@Slf4j
public class LessonController {
    
    @Autowired
    private LessonService lessonService;
    
    @Autowired
    private UserService tutorService;
    
    @Autowired
    private StudentService studentService;

    @Autowired
    private PackService packService;

    /**
     * Get all lessons
     * 
     * @return List of all lessons in the system
     * @apiNote GET /api/lessons
     */
    @GetMapping
    public ResponseEntity<List<Lesson>> getAllLessons() {
        return ResponseEntity.ok(lessonService.getAllLessons());
    }
    
    /**
     * Get lesson by ID
     * 
     * @param id The lesson ID
     * @return Lesson entity if found, 404 Not Found otherwise
     * @apiNote GET /api/lessons/{id}
     */
    @GetMapping("/{id}")
    public ResponseEntity<Lesson> getLessonById(@PathVariable Long id) {
        Optional<Lesson> lesson = lessonService.getLessonById(id);
        return lesson.map(ResponseEntity::ok)
                     .orElse(ResponseEntity.notFound().build());
    }
    
    /**
     * Get all lessons for a specific tutor
     * 
     * @param tutorId The tutor ID
     * @return List of lessons taught by the specified tutor
     * @apiNote GET /api/lessons/tutor/{tutorId}
     */
    @GetMapping("/tutor/{tutorId}")
    public ResponseEntity<List<Lesson>> getLessonsByTutor(@PathVariable Long tutorId) {
        return ResponseEntity.ok(lessonService.getLessonsByTutor(tutorId));
    }
    
    /**
     * Get paginated lessons for a specific tutor
     * 
     * @param tutorId The tutor ID
     * @param limit Maximum number of lessons to return (optional)
     * @param offset Number of lessons to skip (optional, default 0)
     * @return JSON object with lessons array, total count, limit, and offset
     * @apiNote GET /api/lessons/tutor/{tutorId}/paginated?limit=20&offset=0
     */
    @GetMapping("/tutor/{tutorId}/paginated")
    public ResponseEntity<?> getLessonsByTutorPaginated(
            @PathVariable Long tutorId,
            @RequestParam(required = false) Integer limit,
            @RequestParam(defaultValue = "0") Integer offset) {
        
        List<Lesson> allLessons = lessonService.getLessonsByTutor(tutorId);
        int totalCount = allLessons.size();
        
        // Sort by startTime descending (most recent first)
        allLessons.sort((a, b) -> b.getStartTime().compareTo(a.getStartTime()));
        
        // Apply pagination if limit is specified
        List<Lesson> paginatedLessons;
        if (limit != null && limit > 0) {
            int fromIndex = Math.min(offset, allLessons.size());
            int toIndex = Math.min(offset + limit, allLessons.size());
            paginatedLessons = allLessons.subList(fromIndex, toIndex);
        } else {
            paginatedLessons = allLessons;
        }
        
        // Convert to simple DTOs to avoid serialization issues
        var lessonDTOs = paginatedLessons.stream().map(lesson -> {
            var dto = new java.util.HashMap<String, Object>();
            dto.put("id", lesson.getId());
            dto.put("description", lesson.getDescription());
            dto.put("startTime", lesson.getStartTime());
            dto.put("endTime", lesson.getEndTime());
            dto.put("tutorId", lesson.getTutor() != null ? lesson.getTutor().getId() : null);
            dto.put("studentId", lesson.getStudent() != null ? lesson.getStudent().getId() : null);
            return dto;
        }).toList();
        
        // Build response JSON
        var response = new java.util.HashMap<String, Object>();
        response.put("lessons", lessonDTOs);
        response.put("total", totalCount);
        response.put("limit", limit);
        response.put("offset", offset);
        
        return ResponseEntity.ok(response);
    }
    
    /**
     * Get all lessons for a specific student
     * 
     * @param studentId The student ID
     * @return List of lessons attended by the specified student
     * @apiNote GET /api/lessons/student/{studentId}
     */
    @GetMapping("/student/{studentId}")
    public ResponseEntity<List<Lesson>> getLessonsByStudent(@PathVariable Long studentId) {
        return ResponseEntity.ok(lessonService.getLessonsByStudent(studentId));
    }
    
    /**
     * Get all lessons between a specific tutor and student
     * 
     * Useful for tracking lesson history between a tutor-student pair.
     * 
     * @param tutorId The tutor ID
     * @param studentId The student ID
     * @return List of lessons between the specified tutor and student
     * @apiNote GET /api/lessons/tutor/{tutorId}/student/{studentId}
     */
    @GetMapping("/tutor/{tutorId}/student/{studentId}")
    public ResponseEntity<List<Lesson>> getLessonsByTutorAndStudent(
            @PathVariable Long tutorId, @PathVariable Long studentId) {
        return ResponseEntity.ok(lessonService.getLessonsByTutorAndStudent(tutorId, studentId));
    }
    
    /**
     * Get lessons within a date range
     * 
     * @param start Start date/time (ISO 8601 format: yyyy-MM-dd'T'HH:mm:ss)
     * @param end End date/time (ISO 8601 format: yyyy-MM-dd'T'HH:mm:ss)
     * @return List of lessons within the specified date range
     * @apiNote GET /api/lessons/date-range?start=2026-01-01T00:00:00&end=2026-01-31T23:59:59
     */
    @GetMapping("/date-range")
    public ResponseEntity<List<Lesson>> getLessonsByDateRange(
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime start,
            @RequestParam @DateTimeFormat(iso = DateTimeFormat.ISO.DATE_TIME) LocalDateTime end) {
        return ResponseEntity.ok(lessonService.getLessonsByDateRange(start, end));
    }
    
    /**
     * Create a new lesson
     * 
     * @param lesson The lesson data to create
     * @return Created lesson with 201 Created status
     * @apiNote POST /api/lessons
     */
    @PostMapping
    public ResponseEntity<?> createLesson(@RequestBody LessonCreateDTO lessonDTO) {
        try {
            log.info("Attempting to create lesson for tutor {} and student {}", lessonDTO.getTutorId(), lessonDTO.getStudentId());
            // Fetch tutor and student by ID
            Optional<User> tutorOpt = tutorService.getUserById(lessonDTO.getTutorId());
            Optional<Student> studentOpt = studentService.getStudentById(lessonDTO.getStudentId());
            
            if (tutorOpt.isEmpty()) {
                log.warn("Tutor not found with ID: {}", lessonDTO.getTutorId());
                return ResponseEntity.badRequest().body("Tutor not found with ID: " + lessonDTO.getTutorId());
            }
            if (studentOpt.isEmpty()) {
                log.warn("Student not found with ID: {}", lessonDTO.getStudentId());
                return ResponseEntity.badRequest().body("Student not found with ID: " + lessonDTO.getStudentId());
            }

            // Reject an exact duplicate (same tutor, student, start and end time) -
            // description is intentionally not part of the comparison.
            if (lessonService.isDuplicateLesson(lessonDTO.getTutorId(), lessonDTO.getStudentId(), lessonDTO.getStartTime(), lessonDTO.getEndTime())) {
                log.warn("Duplicate lesson rejected for tutor {} and student {} at {}-{}", lessonDTO.getTutorId(), lessonDTO.getStudentId(), lessonDTO.getStartTime(), lessonDTO.getEndTime());
                return ResponseEntity.status(HttpStatus.CONFLICT)
                    .body("A lesson already exists for this tutor, student and time slot");
            }

            // Create lesson entity
            Lesson lesson = new Lesson();
            lesson.setDescription(lessonDTO.getDescription());
            lesson.setStartTime(lessonDTO.getStartTime());
            lesson.setEndTime(lessonDTO.getEndTime());
            lesson.setTutor(tutorOpt.get());
            lesson.setStudent(studentOpt.get());

            // If the student has an active pack with hours still available, draw this lesson from it.
            // If the lesson only partially fits, it's split: the part that fits stays in the pack,
            // the remainder is saved as a separate, unassigned lesson.
            Optional<Pack> activePack = packService.findActivePackWithAvailableHours(lessonDTO.getStudentId(), lessonDTO.getStartTime());
            Lesson savedLesson;
            if (activePack.isPresent()) {
                log.info("Assigning lesson to pack {} for student {}", activePack.get().getId(), lessonDTO.getStudentId());
                savedLesson = packService.assignLessonToPack(activePack.get(), lesson);
            } else {
                savedLesson = lessonService.saveLesson(lesson);
            }
            log.info("Successfully created lesson with ID {}", savedLesson.getId());
            return ResponseEntity.status(HttpStatus.CREATED).body(savedLesson);
        } catch (Exception e) {
            log.error("Error creating lesson: {}", e.getMessage(), e);
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                .body("Error creating lesson: " + e.getMessage());
        }
    }
    
    /**
     * Update an existing lesson
     *
     * Accepts the same flat-ID DTO shape as lesson creation (studentId/tutorId)
     * rather than the raw entity, since Lesson's student/tutor fields are
     * write-only via their related entities and aren't deserializable from
     * plain IDs on the entity itself.
     *
     * Re-runs the same pack-assignment/splitting logic lesson creation uses
     * (see createLesson below), since changing the student or the duration can
     * change which pack, if any, the lesson should draw from. The lesson is
     * first detached from whatever pack it's currently in and saved, so the
     * pack's used-hours calculation doesn't still count this lesson's
     * pre-edit duration when deciding how much room is left - then it's
     * re-assigned (and split again if it only partially fits) exactly as a
     * freshly created lesson would be.
     *
     * @param id The lesson ID to update
     * @param dto The updated lesson data (description, startTime, endTime, tutorId, studentId)
     * @return Updated lesson if found, 404 Not Found if lesson/tutor/student don't exist
     * @apiNote PUT /api/lessons/{id}
     */
    @PutMapping("/{id}")
    public ResponseEntity<?> updateLesson(@PathVariable Long id, @RequestBody LessonCreateDTO dto) {
        Optional<Lesson> existingLesson = lessonService.getLessonById(id);
        if (existingLesson.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        Optional<User> tutor = tutorService.getUserById(dto.getTutorId());
        Optional<Student> student = studentService.getStudentById(dto.getStudentId());

        if (tutor.isEmpty()) {
            return ResponseEntity.badRequest().body("Tutor not found with ID: " + dto.getTutorId());
        }
        if (student.isEmpty()) {
            return ResponseEntity.badRequest().body("Student not found with ID: " + dto.getStudentId());
        }

        // Reject an exact duplicate (same tutor, student, start and end time) -
        // description is intentionally not part of the comparison. The lesson being
        // updated is excluded so it doesn't collide with itself.
        if (lessonService.isDuplicateLesson(dto.getTutorId(), dto.getStudentId(), dto.getStartTime(), dto.getEndTime(), id)) {
            log.warn("Duplicate lesson rejected on update for tutor {} and student {} at {}-{}", dto.getTutorId(), dto.getStudentId(), dto.getStartTime(), dto.getEndTime());
            return ResponseEntity.status(HttpStatus.CONFLICT)
                .body("A lesson already exists for this tutor, student and time slot");
        }

        Lesson lesson = existingLesson.get();
        lesson.setDescription(dto.getDescription());
        lesson.setStartTime(dto.getStartTime());
        lesson.setEndTime(dto.getEndTime());
        lesson.setTutor(tutor.get());
        lesson.setStudent(student.get());

        lesson.setPack(null);
        lesson = lessonService.saveLesson(lesson);

        Optional<Pack> activePack = packService.findActivePackWithAvailableHours(dto.getStudentId(), dto.getStartTime());
        Lesson savedLesson = activePack.isPresent()
                ? packService.assignLessonToPack(activePack.get(), lesson)
                : lesson;

        return ResponseEntity.ok(savedLesson);
    }
    
    /**
     * Delete a lesson
     * 
     * @param id The lesson ID to delete
     * @return 204 No Content if deleted successfully, 404 Not Found if lesson doesn't exist
     * @apiNote DELETE /api/lessons/{id}
     */
    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteLesson(@PathVariable Long id) {
        if (lessonService.getLessonById(id).isEmpty()) {
            return ResponseEntity.notFound().build();
        }
        lessonService.deleteLesson(id);
        return ResponseEntity.noContent().build();
    }
}
