# Tutorly Backend API - Technical Documentation

---

**Document**: 01_Java_Backend_API.md  
**Last Updated**: November 20, 2026  
**Version**: 1.0.0  
**Author**: Tutorly Development Team  

---

## 📋 Table of Contents
- [Overview](#overview)
- [Quick Reference](#quick-reference)
- [System Architecture](#system-architecture)
- [Technology Stack](#technology-stack)
- [Observability & Logging](#observability--logging)
- [Data Model](#data-model)
- [Architectural Pattern](#architectural-pattern)
- [Main Components](#main-components)
- [Request Flow](#request-flow)
- [Setup and Configuration](#setup-and-configuration)
- [API Endpoints](#api-endpoints)

---

## Overview

The **Tutorly Backend API** is a RESTful application developed in Java with Spring Boot that manages the tutoring system. It provides complete functionality for managing students, tutors, lessons, bookings, tests, and calendar notes.

### Main Features
- ✅ Complete RESTful API with API Key authentication
- ✅ Data persistence with PostgreSQL and JPA/Hibernate
- ✅ 3-tier architecture (Controller-Service-Repository)
- ✅ HTTPS support with SSL certificates
- ✅ Desktop GUI for server management
- ✅ Relational database with referential integrity

---

## Quick Reference

### Common Commands

| Command | Description |
|---------|-------------|
| `mvn spring-boot:run` | Start backend server (development) |
| `mvn clean package` | Build JAR file for production |
| `mvn test` | Run all tests |
| `./run-gui.sh` | Start GUI launcher (Linux/Mac) |
| `run-gui.bat` | Start GUI launcher (Windows) |
| `./test-api.sh` | Test API endpoints |

### Key Endpoints

| Endpoint | Method | Description | Authentication |
|----------|--------|-------------|----------------|
| `/api/students` | GET | List all students | API Key |
| `/api/students/{id}` | GET | Get student by ID | API Key |
| `/api/students` | POST | Create new student | API Key |
| `/api/students/{id}` | PUT | Update student | API Key |
| `/api/students/{id}` | DELETE | Erase (anonymize) student | API Key |
| `/api/users` | GET | List all users (tutors, STAFF, GUEST) | API Key |
| `/api/lessons` | GET | List all lessons | API Key |
| `/api/lessons` | POST | Create new lesson (auto-drawn from an active pack if one is eligible) | API Key |
| `/api/packs/student/{studentId}` | GET | List a student's packs, with computed `usedHours`/`unassignedHours` | API Key |
| `/api/packs` | POST | Create new pack (retroactively absorbs the student's unassigned lessons) | API Key |
| `/api/packs/{id}/close` | PUT | Close a pack (sets its closure date to today) | API Key |
| `/api/prenotations` | GET | List bookings | API Key |
| `/api/calendar-notes` | GET | List calendar notes | API Key |
| `/api/tests` | GET | List tests (evaluations) | API Key |
| `/api/tests` | POST | Create new test | API Key |

### Configuration Files

| File | Purpose | Location |
|------|---------|----------|
| `application.properties` | Main configuration | `src/main/resources/` |
| `pom.xml` | Maven dependencies | Root directory |
| `launcher-config.properties` | GUI configuration | `src/main/java/` |
| `keystore.p12` | SSL certificate | `src/main/resources/` |

### Default Ports

- **HTTPS**: 8443 (production and development)
- **Database**: 5432 (PostgreSQL default)

### Quick Troubleshooting

| Issue | Solution |
|-------|----------|
| Port 8443 already in use | Change `server.port` in application.properties or kill process |
| Database connection failed | Verify PostgreSQL is running and credentials are correct |
| API key invalid | Check `X-API-Key` header matches configured key |
| SSL certificate error | Regenerate keystore or use HTTP in development |

---

## System Architecture

> **📖 For the complete system architecture**, see [00_Project_Overview.md - System Architecture](00_Project_Overview.md#system-architecture)

### Spring Boot Application Internal Architecture

This section details the internal structure of the Java backend component:

```
┌─────────────────────────────────────────────────────────────┐
│                    SPRING BOOT APPLICATION                  │
│                                                             │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              CONFIG LAYER                            │   │
│  │  - ApiKeyInterceptor (Authentication)                │   │
│  │  - WebConfig (CORS, Interceptors)                    │   │
│  │  - HttpsRedirectConfig (SSL)                         │   │
│  └──────────────────────────────────────────────────────┘   │
│                        │                                    │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              CONTROLLER LAYER                        │   │
│  │  - StudentController    - UserController             │   │
│  │  - LessonController     - PrenotationController      │   │
│  │  - AdminController      - TestController             │   │
│  │  - CalendarNoteController                            │   │
│  └────────────────────┬─────────────────────────────────┘   │
│                       │                                     │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              SERVICE LAYER (Business Logic)          │   │
│  │  - StudentService       - UserService                │   │
│  │  - LessonService        - PrenotationService         │   │
│  │  - AdminService         - TestService                │   │
│  │  - CalendarNoteService                               │   │
│  └────────────────────┬─────────────────────────────────┘   │
│                       │                                     │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              REPOSITORY LAYER (Data Access)          │   │
│  │  - StudentRepository    - UserRepository             │   │
│  │  - LessonRepository     - PrenotationRepository      │   │
│  │  - AdminRepository      - TestRepository             │   │
│  │  - CalendarNoteRepository - PackRepository           │   │
│  └────────────────────┬─────────────────────────────────┘   │
│                       │                                     │
│  ┌──────────────────────────────────────────────────────┐   │
│  │              ENTITY LAYER (Domain Model)             │   │
│  │  @Entity Classes with JPA annotations                │   │
│  └────────────────────┬─────────────────────────────────┘   │
│                       │                                     │
└───────────────────────┼─────────────────────────────────────┘
                        │ JDBC/Hibernate
                        ▼
                 PostgreSQL Database
```

---

## Technology Stack

> **📖 For the complete technology stack overview**, see [00_Project_Overview.md - Technology Stack](00_Project_Overview.md#technology-stack)

### Java Backend Specific Technologies

**Core:**
- **Java 21** - Programming language  
- **Spring Boot 3.4.1** - Application framework  
- **Spring Data JPA** - Persistence abstraction  
- **Hibernate** - ORM (Object-Relational Mapping)  
- **Maven** - Build tool and dependency management

**Security:**
- **API Key Authentication** - Authentication via HTTP headers  
- **SSL/TLS (HTTPS)** - Encrypted communication  
- **Keystore PKCS12** - Certificate management

**UI:**
- **Swing GUI** - Graphical interface for server configuration

---

## Observability & Logging

### Key Capabilities
- **Aspect-Oriented Logging (AOP):** Methods in `@RestController` and `@Service` classes are automatically intercepted by `LoggingAspect.java` using AspectJ to seamlessly log inputs, outputs, and execution times without polluting the business code.
- **Mapped Diagnostic Context (MDC):** Each HTTP Request receives a unique `traceId` inside the MDC (via `MdcInterceptor.java`), ensuring that asynchronous traces and multiple microservice hops can be correlated seamlessly using Grafana Loki or the ELK stack.
- **Global Exception Handling:** Handled via `@RestControllerAdvice` in `GlobalExceptionHandler.java`. It prevents internal stack traces from leaking to the frontend while producing structured JSON error representations and logging the comprehensive crash stack internally via `.error()`.
- **Logback Profiles:** 
  - **Dev Profile:** Generates color-coded, rigidly tabular output in the CLI. The package names are abbreviated to save space and the exceptions are formatted compactly to highlight the real root cause directly.
  - **Prod Profile:** Triggers `LogstashEncoder` output wrapped inside an `ch.qos.logback.classic.AsyncAppender`. It writes logs asynchronously in pure JSON format to prevent I/O disk bottlenecks on production servers.

> **Note:** Hibernate SQL Debug logging is explicitly disabled by default in `application.properties` (`spring.jpa.properties.hibernate.format_sql=false`) to prevent console flooding.

---

## Data Model

### Main Entities

```
┌─────────────┐         ┌────────────────────────────────┐
│Admin        │───┐     │User  (table: app_user)         │
│             │   │     │                                │
│-id          │   │     │-id                             │
│-mail        │   │     │-username                       │
│-password    │   │     │-password                       │
│-username    │   │     │-mail                           │
└─────────────┘   │     │-status                         │
   ┌──────────────┴───┐ │-role (GENERIC | STAFF | GUEST) │
   │AdminCreatesUser  │ └────────────────┬───────────────┘
   │-admin_id (FK)    │                  │
   │-user_id (FK)     │                  │
   │-timestamp        │                  │
   └──────────────────┘                  │
                                         │
                                         │
         ┬───────────────────┬───────────┴───────┬───────────────────┬
         │                   │                   │                   │
┌────────────────┐  ┌────────────────┐  ┌────────────────┐  ┌────────────────┐
│Lesson          │  │Prenotation     │  │Test            │  │CalendarNote    │
│                │  │                │  │                │  │                │
│-id             │  │-id             │  │-id             │  │-id             │
│-description    │  │-startTime      │  │-day            │  │-description    │
│-startTime      │  │-endTime        │  │-description    │  │-startTime      │
│-endTime        │  │-flag           │  │-subject        │  │-endTime        │
│-user (tutor)   │  │-student        │  │-mark           │  │-creator        │
│-student        │  │-user (tutor)   │  │-user (tutor)   │  │-users (M:N)    │
│-pack (nullable)│  │-creator        │  │-student        │  └────────┬───────┘
└────────┬───────┘  └────────┬───────┘  └────────┬───────┘           │
         │                   │                   │                   │
         │                   │                   │                   │
         ┴───────────────────┴─────────┬─────────┴───────────────────┴
                                       │
                    ┌────────────────────────────────────┐
                    │Student                             │
                    │                                    │
                    │-id                                 │
                    │-name                               │
                    │-surname                            │
                    │-studentClass                       │
                    │-description                        │
                    │-status                             │
                    │-user  (GUEST account, optional FK) │
                    │                                    │
                    │-lessons                            │
                    │-prenotations                       │
                    │-tests                              │
                    │-packs                              │
                    └──────────────────┬─────────────────┘
                                       │
                                       │
                    ┌────────────────┐
                    │Pack            │
                    │                │
                    │-id             │
                    │-hours          │
                    │-createdAt      │
                    │-startTime      │
                    │-closureDate    │
                    │-student        │
                    └────────────────┘
```

> **Note:** Two relationships aren't drawn above because routing them would cross several other lines: the `User → Student` **GUEST link** (`Student.user`, optional - a `GUEST` account can be linked to one or more students) and the `Pack → Lesson` **optional draw-down link** (`Lesson.pack`, nullable - a lesson doesn't have to come from a package). Both are fully described in the numbered relationship list below.
>
> See [Tests](#tests) and [Users](#users) below for the full, up-to-date field lists.

#### 1. **Admin → User** (Many-to-Many with associative entity)
- An admin can create multiple users (tutors, STAFF, or GUEST accounts)
- A user can be created by multiple admins (joint management)
- Tracking through `AdminCreatesUser` entity with timestamp

#### 2. **User → Lesson** (One-to-Many, as tutor)
- A tutor conducts many lessons
- A lesson has exactly one tutor

#### 3. **Student → Lesson** (One-to-Many)
- A student participates in many lessons
- A lesson has exactly one student

#### 4. **User → Prenotation** (One-to-Many, dual role)
- **As assigned tutor**: manages the booking
- **As creator**: created the booking (can be different from the tutor)

#### 5. **Student → Prenotation** (One-to-Many)
- A student has many bookings
- A booking belongs to one student

#### 6. **User → Test** (One-to-Many, as tutor)
- A tutor administers many tests
- A test is administered by one tutor

#### 7. **Student → Test** (One-to-Many)
- A student takes many tests
- A test is taken by one student

#### 8. **User ↔ CalendarNote** (Many-to-Many)
- A tutor can have many calendar notes
- A note can be associated with multiple tutors
- A tutor (creator) creates the note

#### 9. **Student → Pack** (One-to-Many)
- A student can have many lesson packages (prepaid hour blocks)
- A package belongs to exactly one student

#### 10. **Pack → Lesson** (One-to-Many, optional)
- A package can have many lessons drawn from it
- A lesson doesn't have to belong to any package (`id_pack` is nullable)

#### 11. **User → Student** (One-to-Many, GUEST link, optional)
- A `GUEST` user (e.g. a parent/guardian) can be linked to one or more students to view their data
- A student is linked to at most one `GUEST` account (`id_user` is nullable)
- **Enforced end-to-end**: `StudentController`'s `/students/guest/{userId}`, `/students/unassigned`, and `PATCH /students/{id}/guest` endpoints manage the link (used by the Node.js Admin Panel's Guest Accounts feature); the Node.js frontend restricts a `GUEST` session to only their linked student(s)' data and pages - see [03_Nodejs_Frontend.md - GUEST Role Access Control](03_Nodejs_Frontend.md#guest-role-access-control)

📚 **For complete database documentation** (installation, configuration, migrations):  
See [07_Database_Configuration.md](07_Database_Configuration.md)

---

## Architectural Pattern

The application follows the **MVC (Model-View-Controller)** pattern adapted for a RESTful architecture, organized into **3 main layers**:

### 1. **Controller Layer** (Presentation)

**Responsibilities:**
- Expose REST endpoints
- Validate HTTP request parameters
- Handle HTTP responses (status codes, headers)
- Convert between JSON and Java objects (via Jackson)

**Example: StudentController**
```java
@RestController
@RequestMapping("/api/students")
@CrossOrigin(origins = "*")
public class StudentController {
    
    @Autowired
    private StudentService studentService;
    
    @GetMapping
    public ResponseEntity<List<Student>> getAllStudents() {
        return ResponseEntity.ok(studentService.getAllStudents());
    }
    
    @GetMapping("/{id}")
    public ResponseEntity<Student> getStudentById(@PathVariable Long id) {
        Optional<Student> student = studentService.getStudentById(id);
        return student.map(ResponseEntity::ok)
                      .orElse(ResponseEntity.notFound().build());
    }
    
    @PostMapping
    public ResponseEntity<Student> createStudent(@RequestBody Student student) {
        Student saved = studentService.saveStudent(student);
        return ResponseEntity.status(HttpStatus.CREATED).body(saved);
    }
}
```

**Interactions:**
- Receives HTTP requests from the client
- Delegates business logic to the **Service Layer**
- Returns formatted HTTP responses

---

### 2. **Service Layer** (Business Logic)

**Responsibilities:**
- Implement business logic
- Orchestrate complex operations across multiple repositories
- Validate data before persistence
- Manage transactions

**Example: StudentService**
```java
@Service
public class StudentService {
    
    @Autowired
    private StudentRepository studentRepository;
    
    public List<Student> getAllStudents() {
        return studentRepository.findAll();
    }
    
    public Optional<Student> getStudentById(Long id) {
        return studentRepository.findById(id);
    }
    
    public List<Student> searchStudents(String searchTerm) {
        return studentRepository.findByNameContainingOrSurnameContaining(
            searchTerm, searchTerm
        );
    }
    
    public Student saveStudent(Student student) {
        // Validation logic or pre-processing
        return studentRepository.save(student);
    }
}
```

**Interactions:**
- Receives requests from the **Controller Layer**
- Calls **Repository Layer** methods to access data
- Can call other Services for complex operations

---

### 3. **Repository Layer** (Data Access)

**Responsibilities:**
- Manage database access
- Provide custom JPA/JPQL queries
- Abstract CRUD operations

**Example: StudentRepository**
```java
@Repository
public interface StudentRepository extends JpaRepository<Student, Long> {
    
    // Queries automatically derived by Spring Data JPA
    List<Student> findByStatus(String status);
    
    List<Student> findByStudentClass(String studentClass);
    
    List<Student> findByNameContainingOrSurnameContaining(
        String name, String surname
    );
    
    // Custom queries with @Query if needed
    // @Query("SELECT s FROM Student s WHERE s.status = :status")
    // List<Student> customQuery(@Param("status") String status);
}
```

**Interactions:**
- Extends `JpaRepository<Entity, ID>` from Spring Data JPA
- Provides standard methods (findAll, findById, save, delete)
- Allows custom queries via naming convention or `@Query`
- Communicates with **Hibernate/JPA** to translate into SQL

---

### 4. **Entity Layer** (Domain Model)

**Responsibilities:**
- Represent database tables as Java classes
- Define relationships between entities
- Map columns and primary/foreign keys

**Example: Student Entity**
```java
@Entity
@Table(name = "student")
// No allowGetters here - that flag only skips a field on *deserialization*,
// not serialization, so it would still serialize the full nested history
// (lessons/prenotations/tests, grades included) to any caller. Found and
// fixed as a real leak - see CHANGELOG.md's `fix(security)` entry on the
// Student/Pack entities.
@JsonIgnoreProperties({"lessons", "prenotations", "tests"})
public class Student {
    
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    
    @Column(name = "name", nullable = false)
    private String name;
    
    @Column(name = "surname", nullable = false)
    private String surname;
    
    @Column(name = "student_class")
    private String studentClass;
    
    @Column(name = "description", columnDefinition = "TEXT")
    private String description;
    
    @Column(name = "status")
    private String status;
    
    // Relationships
    @OneToMany(mappedBy = "student", cascade = CascadeType.ALL, 
               orphanRemoval = true)
    private Set<Lesson> lessons = new HashSet<>();
    
    @OneToMany(mappedBy = "student", cascade = CascadeType.ALL)
    private Set<Prenotation> prenotations = new HashSet<>();
    
    @OneToMany(mappedBy = "student", cascade = CascadeType.ALL)
    private Set<Test> tests = new HashSet<>();
    
    // Constructors, getters, setters...
}
```

**Key Annotations:**
- `@Entity`: Marks the class as a JPA entity
- `@Table(name = "...")`: Specifies the table name
- `@Id`: Defines the primary key
- `@GeneratedValue`: Auto-increment ID
- `@Column`: Maps fields to columns
- `@OneToMany`, `@ManyToOne`, `@ManyToMany`: Define relationships
- `@JsonIgnoreProperties`: Prevents infinite loops in JSON serialization

---

### 5. **DTO Layer** (Data Transfer Objects)

**Responsibilities:**
- Separate domain model from API contracts
- Reduce JSON payload complexity
- Prevent exposure of sensitive data

**Example: LessonCreateDTO**
```java
public class LessonCreateDTO {
    private String description;
    private LocalDateTime startTime;
    private LocalDateTime endTime;
    private Long tutorId;      // Only ID, not the entire User object
    private Long studentId;    // Only ID, not the entire Student object
    
    // Getters, setters, constructors...
}
```

**Advantages:**
- Avoids sending complete objects with circular references
- Simplifies input data validation
- Allows for lighter APIs

---

### 6. **Config Layer** (Configuration)

**Responsibilities:**
- Configure Spring application
- Implement security (API Key)
- Manage CORS and HTTPS

#### **ApiKeyInterceptor**
Intercepts all requests to `/api/**` and validates the API Key:

```java
@Component
public class ApiKeyInterceptor implements HandlerInterceptor {
    
    private static final String API_KEY_HEADER = "X-API-Key";
    
    @Value("${api.security.keys}")
    private String validApiKeysString;
    
    @Override
    public boolean preHandle(HttpServletRequest request, 
                            HttpServletResponse response, 
                            Object handler) throws Exception {
        String apiKey = request.getHeader(API_KEY_HEADER);
        
        if (apiKey == null || !validApiKeys.contains(apiKey)) {
            response.setStatus(HttpServletResponse.SC_UNAUTHORIZED);
            return false; // Block the request
        }
        
        return true; // Allow the request
    }
}
```

#### **WebConfig**
Registers interceptors and configures CORS:

```java
@Configuration
public class WebConfig implements WebMvcConfigurer {
    
    @Autowired
    private ApiKeyInterceptor apiKeyInterceptor;
    
    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(apiKeyInterceptor)
                .addPathPatterns("/api/**");
    }
    
    @Override
    public void addCorsMappings(CorsRegistry registry) {
        registry.addMapping("/**")
                .allowedOrigins("*")
                .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
                .allowedHeaders("*");
    }
}
```

---

## Request Flow

### Example: Creating a Student

```
1. CLIENT
   POST https://localhost:8443/api/students
   Headers: {
       "X-API-Key": "MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu",
       "Content-Type": "application/json"
   }
   Body: {
       "name": "Marco",
       "surname": "Rossi",
       "studentClass": "3A",
       "description": "Good at mathematics",
       "status": "ACTIVE"
   }

2. ApiKeyInterceptor
   ✓ Validates X-API-Key header
   ✓ Compares with api.security.keys
   ✓ If valid → continue, otherwise → 401 Unauthorized

3. StudentController.createStudent()
   ✓ Receives @RequestBody Student
   ✓ Jackson deserializes JSON → Student object
   ✓ Calls studentService.saveStudent(student)

4. StudentService.saveStudent()
   ✓ Can validate business rules
   ✓ Calls studentRepository.save(student)

5. StudentRepository (Spring Data JPA)
   ✓ Generates SQL query: INSERT INTO student VALUES (...)
   ✓ Hibernate executes the query on PostgreSQL
   ✓ Returns Student with generated ID

6. Return to Controller
   ✓ StudentService returns saved Student
   ✓ Controller creates ResponseEntity with status 201 CREATED
   ✓ Jackson serializes Student → JSON

7. RESPONSE to CLIENT
   HTTP 201 Created
   Body: {
       "id": 42,
       "name": "Marco",
       "surname": "Rossi",
       "studentClass": "3A",
       "description": "Good at mathematics",
       "status": "ACTIVE"
   }
```

---

### Example: Retrieving Student's Lessons (with Relationships)

```
1. CLIENT
   GET https://localhost:8443/api/students/42
   Headers: { "X-API-Key": "..." }

2. ApiKeyInterceptor → ✓ Validates API Key

3. StudentController.getStudentById(42)
   ✓ Calls studentService.getStudentById(42)

4. StudentService.getStudentById(42)
   ✓ Calls studentRepository.findById(42)

5. StudentRepository (JPA)
   ✓ SELECT * FROM student WHERE id = 42
   ✓ Hibernate loads Student entity

6. Lazy Loading of Relationships
   ✓ @OneToMany for lessons is LAZY by default
   ✓ If the controller accesses student.getLessons():
      → Hibernate executes SELECT * FROM lesson WHERE id_student = 42
   ✓ Loads the connected Lesson entities

7. JSON Serialization
   ✓ @JsonIgnoreProperties on Student prevents infinite loops
   ✓ lessons is excluded from standard serialization

8. RESPONSE
   {
       "id": 42,
       "name": "Marco",
       "surname": "Rossi",
       "studentClass": "3A",
       "status": "ACTIVE"
       // "lessons" excluded to avoid excessive payloads
   }
```

---

## Main Components

### 1. Controllers

| Controller | Base Endpoint | Responsibilities |
|------------|--------------|------------------|
| `StudentController` | `/api/students` | Student CRUD, search by status/class |
| `UserController` | `/api/users` | User CRUD, authentication, role management (tutors, STAFF, GUEST) |
| `LessonController` | `/api/lessons` | Lesson CRUD, search by tutor/student/period; auto-assigns/splits lessons against the student's active pack on create |
| `PackController` | `/api/packs` | Pack CRUD, close a pack, per-student list with computed used/unassigned hours |
| `PrenotationController` | `/api/prenotations` | Booking CRUD, confirm/reject |
| `AdminController` | `/api/admins` | Admin CRUD, tutor creation |
| `TestController` | `/api/tests` | Test CRUD, search by student/tutor |
| `CalendarNoteController` | `/api/calendar-notes` | Calendar note CRUD, event management |

### 2. Services

Each controller has its dedicated service with the same naming:
- `StudentService`
- `UserService`
- `LessonService`
- `PackService`
- `PrenotationService`
- `AdminService`
- `TestService`
- `CalendarNoteService`

`PackService` also holds the pack/lesson matching logic (`findActivePackWithAvailableHours`, `assignLessonToPack`, `assignUnassignedLessonsSince`) and is autowired directly into `LessonController` - see [Packs](#packs) below.

**Common Service Functions:**
- Business logic validation
- Orchestration of complex operations
- Transaction management (`@Transactional`)
- DTO ↔ Entity transformation

### 3. Repositories

Based on **Spring Data JPA** with derived methods:

```java
// Example of derived queries
List<Student> findByStatus(String status);
List<Lesson> findByTutorIdAndStartTimeBetween(Long tutorId, 
                                               LocalDateTime start, 
                                               LocalDateTime end);
Optional<User> findByUsername(String username);
```

### 4. Entity Relationships

#### Cascading Behavior
```java
// Example: deleting a Student removes all their Lessons
@OneToMany(mappedBy = "student", 
           cascade = CascadeType.ALL, 
           orphanRemoval = true)
private Set<Lesson> lessons;
```

#### JSON Handling
```java
// Prevents infinite loops in serialization. Don't add allowGetters = true -
// it only skips deserialization, not serialization, so the excluded fields
// would still be sent to the browser (a real leak this app shipped and fixed
// on Student/Pack - see CHANGELOG.md).
@JsonIgnoreProperties({"lessons", "prenotations"})
```

---

## Security

### API Key Authentication

**Mechanism:**
1. Client sends request with `X-API-Key` header
2. `ApiKeyInterceptor` intercepts the request
3. Compares the key with valid ones in `application.properties`
4. If valid → proceed, otherwise → `401 Unauthorized`

**Configuration:**
```properties
api.security.keys=MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu,AnotherKey123
```

**Example request:**
```bash
curl -X GET https://localhost:8443/api/students \
     -H "X-API-Key: MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu"
```

### HTTPS/SSL

**SSL Configuration:**
```properties
server.ssl.enabled=true
server.ssl.key-store=classpath:keystore.p12
server.ssl.key-store-password=tutorly123
server.ssl.key-store-type=PKCS12
server.ssl.key-alias=tutorly
```

**Keystore Generation:**
```bash
keytool -genkeypair -alias tutorly \
        -keyalg RSA -keysize 2048 \
        -storetype PKCS12 -keystore keystore.p12 \
        -validity 3650
```

### CORS (Cross-Origin Resource Sharing)

Configured in `WebConfig` to allow requests from Node.js frontend:

```java
registry.addMapping("/**")
        .allowedOrigins("*")  // In production: specify domains
        .allowedMethods("GET", "POST", "PUT", "DELETE", "OPTIONS")
        .allowedHeaders("*");
```

---

## Setup and Configuration

> **📖 For complete system prerequisites**, see [00_Project_Overview.md - Prerequisites](00_Project_Overview.md#prerequisites)

### Component-Specific Requirements

- **Java 21** or higher (JDK required)
- **Maven 3.8+** (included via Maven Wrapper)
- **PostgreSQL 12+** running and accessible

### 1. Clone Repository

```bash
git clone <repository-url>
cd Tutorly/Java/backend-api
```

### 2. Database Configuration

Create the PostgreSQL database:

```sql
CREATE DATABASE tutorly_db;
CREATE USER tutorly_admin WITH PASSWORD 'tutorly1234?';
GRANT ALL PRIVILEGES ON DATABASE tutorly_db TO tutorly_admin;
```

### 3. Application Properties Configuration

`src/main/resources/application.properties` is git-ignored (it holds local DB credentials and the API key), so it is **not present after cloning** and won't be recreated automatically if deleted - create it yourself with the values below before starting the backend:

```properties
# Database Configuration
spring.datasource.url=jdbc:postgresql://localhost:5432/tutorly_db
spring.datasource.username=tutorly_admin
spring.datasource.password=tutorly1234?
spring.datasource.driver-class-name=org.postgresql.Driver

# JPA/Hibernate
spring.jpa.hibernate.ddl-auto=update
spring.jpa.show-sql=true
spring.jpa.properties.hibernate.dialect=org.hibernate.dialect.PostgreSQLDialect
spring.jpa.properties.hibernate.format_sql=true

# Server Configuration
server.port=8443
server.ssl.enabled=true
server.ssl.key-store=classpath:keystore.p12
server.ssl.key-store-password=tutorly123
server.ssl.key-store-type=PKCS12
server.ssl.key-alias=tutorly

# API Security
api.security.keys=MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu
```

### 4. Build and Run

#### Option A: Maven Command Line

```bash
# Build
mvn clean install

# Run
mvn spring-boot:run

# In case those commands doasn't work use the following command before calling them:
set JAVA_HOME=C:\Program Files\Java\jdk-21
```

#### Option B: GUI Launcher

```bash
# Start the GUI
java -jar target/backend-api-0.0.1-SNAPSHOT.jar com.tutorly.app.backend_api.gui.ServerLauncherGUI
```

The GUI allows you to:
- Configure database parameters
- Start/stop the server
- View real-time logs

#### Option C: Bash Script (Linux/Mac)

```bash
chmod +x run-gui.sh
./run-gui.sh
```

#### Option D: Batch Script (Windows)

```cmd
run-gui.bat
```

### 5. Verify Startup

```bash
# Test endpoint
curl -k -X GET https://localhost:8443/api/students \
     -H "X-API-Key: MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu"
```

**Expected output:** `[]` (empty list if no students exist)

---

## API Endpoints

### Base URL
```
https://localhost:8443/api
```

### Required Header
```
X-API-Key: <your-api-key>
```

---

### Students

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/students` | List all students |
| GET | `/students/{id}` | Student details by ID |
| GET | `/students/status/{status}` | Students by status (ACTIVE, INACTIVE) |
| GET | `/students/class/{class}` | Students by class (e.g., "3A") |
| GET | `/students/search?q={query}` | Search by name/surname |
| GET | `/students/unassigned` | Students with no `GUEST` account linked (`id_user IS NULL`) - the pool a `GUEST` can be assigned to |
| GET | `/students/guest/{userId}` | Students currently linked to a given `GUEST` account |
| POST | `/students` | Create new student |
| PUT | `/students/{id}` | Update student - accepts a full `Student` body, see the warning below before using this for a partial edit |
| PATCH | `/students/{id}/guest` | Assign or unassign a student's `GUEST` account - body `{ "userId": 17 }`, or `{ "userId": null }` to unassign |
| PATCH | `/students/{id}/name` | Rename a student - body `{ "name": "...", "surname": "..." }`, both required and non-blank |
| POST | `/students/{id}/merge` | Merge a duplicate student (`mergeId`) into `{id}`, then **hard-delete** the duplicate - body `{ "mergeId": 23 }`. See below, a real delete, not the anonymizing one |
| DELETE | `/students/{id}` | **Erase** (anonymize) a student - see below, not a hard delete |

**Example Request Body (POST):**
```json
{
  "name": "Marco",
  "surname": "Rossi",
  "studentClass": "3A",
  "description": "Excellent in mathematics",
  "status": "ACTIVE"
}
```

The `/unassigned`, `/guest/{userId}`, and `PATCH /{id}/guest` endpoints back the Node.js Admin Panel's Guest Accounts feature (student assignment) and the Node.js frontend's GUEST-role data scoping - see [03_Nodejs_Frontend.md - Admin Panel - Guest Accounts](03_Nodejs_Frontend.md#admin-panel---guest-accounts) and [03_Nodejs_Frontend.md - GUEST Role Access Control](03_Nodejs_Frontend.md#guest-role-access-control). `PATCH /{id}/name` backs the Admin Panel's inline student rename - see [03_Nodejs_Frontend.md - API Endpoints - Admin](03_Nodejs_Frontend.md#api-endpoints---admin-tutors-students-guest-accounts).

**⚠️ `PUT /{id}` is a full-object replace, not a partial update - and `Student.user` isn't one of its fields.** `Student.user` (the linked `GUEST` account) is annotated `@JsonBackReference`, so it's never deserialized from an incoming request body, regardless of what's sent. A caller that does "fetch the student, change one field, PUT the whole object back" - the obvious way to implement a partial edit against this endpoint - will silently **clear that student's `GUEST` link on every single call**, since the deserialized `Student` always has `user = null`. This is exactly why `PATCH /{id}/guest` and `PATCH /{id}/name` exist instead: each loads the already-managed entity via `studentService.getStudentById(id)` and mutates only its own field(s) directly, never touching `user` (or any other field the caller didn't ask to change). Any future "edit one field" endpoint on `Student` should follow the same pattern, not `PUT /{id}`.

**`DELETE /{id}` anonymizes, it doesn't delete** (same contract as `Users`/`Admins` below - see [Erasure (GDPR-style "delete")](#erasure-gdpr-style-delete-instead-of-hard-delete) for the shared rationale). Scrubs `name` ("Erased"), `surname` ("Student \<id\>"), and `description` (null), sets `status` to `BLOCKED`, and stamps `anonymizedAt`. `class`, every collection (packs/lessons/tests/prenotations), and the linked `GUEST` (`Student.user`) are left untouched - a GUEST can be linked to more than one student, so severing that link on erasure would be the wrong default. Returns `200` with the anonymized student, `404` if the id doesn't exist, `409` if it was already anonymized (checked via `anonymizedAt != null` - re-erasing is a no-op, not a re-scramble).

**`POST /{id}/merge` is the one genuine hard delete left in this API** - for cleaning up a real duplicate entry (the same student entered twice by mistake), not GDPR erasure, so anonymizing wouldn't fit. Backs the Node.js Admin Panel's "Possible Duplicate Students" list - see [03_Nodejs_Frontend.md - Duplicate Students](03_Nodejs_Frontend.md#duplicate-students). `StudentService#mergeStudents(keepId, mergeId)` runs the whole thing in one transaction:
1. Every `Lesson`, `Prenotation`, `Test`, and `Pack` belonging to `mergeId` is reassigned to `{id}` (the "keep" student) - nothing is dropped.
2. If `mergeId` has a linked `GUEST` account and `{id}` doesn't already have one of its own, that link is carried over too. `{id}`'s own existing guest link, if it has one, is **never** overwritten.
3. `mergeId` is deleted outright via `studentRepository.delete(...)` - an actual `DELETE`, not `anonymizedAt` being stamped.

Returns `200` with the kept student, `400` if either id doesn't exist or `{id}` equals `mergeId`. Each call merges exactly one duplicate; merging a group of 3+ duplicates into one "keep" means calling this once per duplicate (the Node.js route does this in a loop, stopping on the first failure).

---

### Users

Entity `User` (table `app_user`, not `user` - `user` is a reserved SQL keyword in PostgreSQL). Covers tutors, STAFF, and GUEST accounts alike; `role` is what distinguishes them. Renamed from `Tutor`/`/api/tutors` - see [06_Database_Migrations.md](06_Database_Migrations.md#manual-sql--code-migration-tutor--app_user-pack-table-guest-role) for the full rationale and migration steps. Other controllers' `/tutor/{tutorId}` sub-paths (Lessons, Prenotations, Tests, Calendar Notes below) were deliberately **not** renamed - they describe the tutor *role* in that relationship, not the account type.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/users` | List all users |
| GET | `/users/{id}` | User details by ID |
| GET | `/users/username/{username}` | User by username |
| GET | `/users/status/{status}` | Users by status |
| GET | `/users/role/{role}` | Users by role (`GENERIC`, `STAFF`, or `GUEST`) |
| POST | `/users` | Create new user |
| PUT | `/users/{id}` | Update user |
| DELETE | `/users/{id}` | **Erase** (anonymize) a user - see below, not a hard delete |
| PATCH | `/users/{id}/status` | Update status only |
| PATCH | `/users/{id}/role` | Update role only |
| PATCH | `/users/{id}/profile` | Update username/email and, optionally, password - see below |
| POST | `/users/login` | Authenticate by username/password, returns the user's ID (legacy - the Node.js frontend does its own bcrypt-based auth, see [05_Service_Modules.md](05_Service_Modules.md)) |

**Example Request Body (POST):**
```json
{
  "username": "mario.rossi",
  "password": "hashedPassword123",
  "mail": "mario.rossi@email.com",
  "status": "ACTIVE",
  "role": "STAFF"
}
```

`mail` (optional `String`, no format check unlike `Admin.mail`) can be set on creation (`POST /users`) or updated later via `PUT /{id}` or `PATCH /{id}/profile`.

`POST /users` also accepts an optional `adminId` (the creating admin's ID) - if present, an `AdminCreatesUser` audit record is created linking that admin to the new user (see [Data Model](#data-model) above). The Node.js Admin Panel always sends the logged-in admin's session ID; any other caller that omits it simply skips the audit record, same behavior as before this field existed.

**`PATCH /{id}/profile`** (`UserController.ProfileUpdate`: `username`, `mail`, `password`, all optional) updates only the fields present in the request body - in particular, `password` is left untouched unless explicitly provided, unlike the raw `PUT /{id}` endpoint (which deserializes a full `User` and would null out the password if the request body omits it). Returns `409 Conflict` if the new `username` is already taken by a different user. The password is expected to already be bcrypt-hashed by the caller, same convention as `POST /users` - the Node.js Admin Panel hashes it before forwarding (see [03_Nodejs_Frontend.md - Admin Panel - Guest Accounts](03_Nodejs_Frontend.md#admin-panel---guest-accounts)).

**`GUEST` role:** used for accounts (e.g. a parent/guardian) restricted to viewing only their linked student(s)' data - see `Student.id_user` in [Data Model](#data-model) and the `/students/guest/{userId}` lookup under [Students](#students) below. Authentication is identical to any other user (`POST /users/login` or the Node.js `POST /login` flow); the actual view restriction is enforced entirely on the Node.js side - see [03_Nodejs_Frontend.md - GUEST Role Access Control](03_Nodejs_Frontend.md#guest-role-access-control) for the middleware and page/data scoping that implements it.

**`DELETE /{id}` anonymizes, it doesn't delete.** Scrubs `username` ("erased-user-\<id\>"), `password` (a random, unusable string), and `mail` (null), sets `status` to `DISCONTINUED`, and stamps `anonymizedAt`. `role` and every collection (lessons, tests, prenotations, calendar notes, and - critically - the `Student.user` GUEST link) are left untouched. Also hard-deletes (not anonymizes) the user's `push_subscription` rows - those hold a real device-identifying browser endpoint + crypto keys with no retention purpose, so removing them outright is safe data minimization. See [Erasure (GDPR-style "delete") instead of hard delete](#erasure-gdpr-style-delete-instead-of-hard-delete) below for why this exists and the shared `200`/`404`/`409` contract.

#### Erasure (GDPR-style "delete") instead of hard delete

`DELETE /{id}` on `Users`, `Students`, and `Admins` all follow the same pattern: **anonymize the row in place, never actually delete it.** This is what a "right to erasure" request needs in practice - personally-identifying fields get scrubbed, but the row itself (and everything hanging off its foreign keys) survives, because these tables sit at the root of `ON DELETE CASCADE` chains that would otherwise take real, still-needed data down with them. Concretely: hard-deleting a `GUEST` `app_user` row cascades to `student` (via `student.id_user`), and from there to every one of that student's prenotations/lessons/tests/packs - anonymizing instead of deleting means the `id` never disappears, so that cascade is simply never triggered by this feature. No foreign key or cascade clause changes anywhere in the schema - they're all still there, they just don't fire.

Each entity has an `anonymizedAt` (`TIMESTAMP`, nullable, no default) column added for this - see [06_Database_Migrations.md](06_Database_Migrations.md#automatic-anonymized_at-column-added-to-admin-app_user-student). All three `DELETE /{id}` endpoints share the same idempotency contract, checked by the controller before calling the service's `eraseX(...)` method:

| State | Response |
|---|---|
| id doesn't exist | `404 Not Found` |
| exists, `anonymizedAt == null` | anonymize + save → `200 OK` with the anonymized entity |
| exists, `anonymizedAt != null` | no-op (never re-scrambles an already-erased row) → `409 Conflict` |

**Out of scope for this pass:** free-text fields elsewhere in the schema (`lesson.description`, `test.description`, `calendar_note.description`) can still mention an erased person by name and are not redacted - flagged as a possible future follow-up, not built now.

---

### Packs

A `Pack` is a prepaid block of tutoring hours purchased for a student. `PackController`/`PackService`/`PackRepository` mirror `TestController`'s flat-ID DTO pattern. Backs the "Packs" card on the Node.js Student Profile page - see [03_Nodejs_Frontend.md - Student Profile Page](03_Nodejs_Frontend.md#student-profile-page).

| Field | Type | Notes |
|-------|------|-------|
| `id` | `Long` | Auto-generated |
| `createdAt` | `LocalDateTime` | Audit-only, defaults to `now()` on the Java side when the entity is instantiated (same pattern as `Prenotation.createdAt`) - not settable via the DTO |
| `startTime` | `LocalDateTime` | Required, user-editable. When the pack is eligible to draw a lesson (see below), a lesson must start *after* this time |
| `hours` | `Double` | Required - total hours purchased |
| `closure` | `LocalDate` | Optional - null while the package is still open/active; set by the close endpoint below |
| `checked` | `String` | `"open"` (default) or `"closed"` - whether a STAFF member has verified the pack was paid/settled. Not settable via the create/update DTO; only via the dedicated endpoint below. Required (`"closed"`) before the pack can be closed |
| `studentId` | `Long` | Required (`@JsonProperty` helper, like `tutorId` on `Test`/`Lesson`) |

`Lesson` gained an optional `packId` field (`Long`, nullable) pointing to the package a lesson was drawn from - a lesson doesn't have to belong to one. `lesson.id_pack`'s FK is `ON DELETE SET NULL` (not `CASCADE`) - deleting a pack clears `packId` on its lessons instead of deleting them, so attendance/billing history is never lost. See [06_Database_Migrations.md](06_Database_Migrations.md#manual-sql--code-migration-tutor--app_user-pack-table-guest-role) for the original table and [06_Database_Migrations.md](06_Database_Migrations.md#manual-sql-pack-timestamps-and-lessonid_pack-on-delete-set-null) for the `createdAt`/`startTime` columns and the `ON DELETE SET NULL` change.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/packs` | List all packs |
| GET | `/packs/{id}` | Pack details by ID |
| GET | `/packs/student/{studentId}` | Packs for a student, each annotated with `usedHours` and, for full-but-open packs, `unassignedHours`/`firstUnassignedLessonStart` (see below) |
| POST | `/packs` | Create a new pack; retroactively assigns any of the student's unassigned lessons starting at or after `startTime` (see below) |
| PUT | `/packs/{id}` | Update a pack (same DTO shape as create) |
| PUT | `/packs/{id}/close` | Close a pack - sets `closure` to today if not already closed. **409 Conflict** if `checked` isn't `"closed"` yet |
| PUT | `/packs/{id}/checked` | Mark a pack as checked (paid/settled) - sets `checked` to `"closed"` if not already. One-way, no endpoint reopens it |
| DELETE | `/packs/{id}` | Delete a pack (its lessons keep their other data, `packId` is set to `null`) |

**Example Request Body (POST):**
```json
{
  "startTime": "2026-08-01T09:00:00",
  "hours": 10,
  "studentId": 10
}
```

#### Business logic (`PackService`)

- **`getUsedHours(pack)`** - sums the duration (in hours) of every lesson currently drawn from a pack.
- **`findActivePackWithAvailableHours(studentId, lessonStartTime)`** - called by `LessonController.createLesson` for every new lesson. A pack is eligible if: it has no `closure` date, `lessonStartTime` is after the pack's `startTime`, and `getUsedHours(pack) < pack.hours`. If a student has more than one eligible pack, the one with the earliest `startTime` is used first (oldest pack drained first).
- **`assignLessonToPack(pack, lesson)`** - draws a lesson from a pack. If the lesson's full duration fits in the pack's remaining hours, the whole lesson is assigned. **If it only partially fits, the lesson is split in two**: the portion that fits (from the lesson's original start time) stays in the pack, and the remainder is saved as a brand-new, unassigned `Lesson` covering the rest of the original time range - exactly as if that portion had been booked outside any pack.
- **`getHoursOutsidePack(pack)` / `getFirstUnassignedLessonStart(pack)`** - for a pack that's full (`usedHours >= hours`) and still open, finds the student's lessons with no pack that started at or after this pack's `startTime` (i.e. hours done once the pack ran out), and the earliest such lesson's start time. Surfaced via `GET /packs/student/{studentId}` as `unassignedHours`/`firstUnassignedLessonStart`, and used by the Node.js frontend to pre-fill a new pack's start date/time so it can absorb them.
- **`assignUnassignedLessonsSince(pack)`** - called right after a pack is created. Finds the student's unassigned lessons starting at or after the new pack's `startTime`, sorted chronologically, and assigns them via `assignLessonToPack` (with the same splitting behavior) until the pack's hours run out.

---

### Lessons

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/lessons` | List all lessons |
| GET | `/lessons/{id}` | Lesson details by ID |
| GET | `/lessons/tutor/{tutorId}` | Lessons by tutor |
| GET | `/lessons/student/{studentId}` | Lessons by student |
| GET | `/lessons/date-range?start={start}&end={end}` | Lessons in period |
| POST | `/lessons` | Create new lesson |
| PUT | `/lessons/{id}` | Update lesson |
| DELETE | `/lessons/{id}` | Delete lesson |

**Example Request Body (POST) - with DTO:**
```json
{
  "description": "Mathematics lesson - Algebra",
  "startTime": "2026-02-16T14:00:00",
  "endTime": "2026-02-16T15:30:00",
  "tutorId": 5,
  "studentId": 10
}
```

`POST /lessons` doesn't accept a `packId` - it's never client-settable. `LessonController.createLesson` always calls `PackService.findActivePackWithAvailableHours` itself and assigns (and, if needed, splits) the lesson against whichever pack qualifies. See [Packs - Business logic](#packs) above.

`PUT /lessons/{id}` re-runs the exact same pack-assignment/splitting logic, since editing a lesson's student or duration can change which pack (if any) it should draw from. The lesson is first detached from its current pack and saved (`pack = null`) - otherwise `getUsedHours` would still count its pre-edit duration against that pack's remaining hours - then re-evaluated via `findActivePackWithAvailableHours`/`assignLessonToPack` using the updated values, splitting again if the new duration overflows the pack it lands in.

**Duplicate rejection (since 3.0.2):** both `POST /lessons` and `PUT /lessons/{id}` reject an exact duplicate - same `tutorId`, `studentId`, `startTime` and `endTime` - with `409 Conflict`; `description` is intentionally excluded from the comparison. `LessonController` checks this via `LessonService.isDuplicateLesson(...)` (backed by `LessonRepository.existsByTutor_IdAndStudent_IdAndStartTimeAndEndTime[AndIdNot]`) right after validating the tutor/student exist, before any pack-assignment logic runs. On update, the lesson's own ID is excluded from the match so it doesn't collide with itself.

---

### Prenotations

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/prenotations` | List all bookings |
| GET | `/prenotations/{id}` | Booking details by ID |
| GET | `/prenotations/student/{studentId}` | Bookings by student |
| GET | `/prenotations/tutor/{tutorId}` | Bookings by tutor |
| GET | `/prenotations/confirmed` | Only confirmed bookings |
| POST | `/prenotations` | Create new booking |
| PUT | `/prenotations/{id}` | Update booking |
| PUT | `/prenotations/{id}/confirm` | Confirm booking |
| DELETE | `/prenotations/{id}` | Delete booking |

**Example Request Body (POST) - with DTO:**
```json
{
  "startTime": "2026-02-20T10:00:00",
  "endTime": "2026-02-20T11:30:00",
  "studentId": 10,
  "tutorId": 5,
  "creatorId": 3
}
```

---

### Tests

Also known as **Evaluations** in the Node.js frontend (`/reports` page) — same entity, same `/api/tests` backend endpoints.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/tests` | List all tests |
| GET | `/tests/{id}` | Test details by ID |
| GET | `/tests/tutor/{tutorId}` | Tests administered by tutor |
| GET | `/tests/student/{studentId}` | Tests by student |
| GET | `/tests/tutor/{tutorId}/student/{studentId}` | Tests between a specific tutor and student |
| GET | `/tests/date-range?start={start}&end={end}` | Tests within a date range (`yyyy-MM-dd`) |
| GET | `/tests/min-mark/{mark}` | Tests with mark >= given value |
| POST | `/tests` | Create new test |
| PUT | `/tests/{id}` | Update test |
| DELETE | `/tests/{id}` | Delete test |

**Example Request Body (POST/PUT) - with DTO:**
```json
{
  "day": "2026-02-15",
  "description": "Mathematics - Algebra quiz",
  "mark": 8.5,
  "subject": "Matematica",
  "tutorId": 5,
  "studentId": 10
}
```

`mark` is a `Double` (0-10 scale, half-point increments like 7.5/8.5 are valid) and is optional - `null` represents an ungraded test. `day` is a plain date (`LocalDate`), not a timestamp. `subject` is a free-text `String`, optional - the entity/DB place no constraint on it, but the Node.js frontend restricts the "Add Evaluation" dropdown to a fixed list defined in `Nodejs/config/subjects.json`.

> **Note:** `findByTutorId`/`findByStudentId` in `TestRepository` had to be renamed to `findByTutor_Id`/`findByStudent_Id` (explicit underscore) to disambiguate the property path once `Test` gained `tutorId`/`studentId` JSON helper getters - without the underscore, Spring Data JPA tried to resolve `tutorId` as a literal attribute instead of traversing the `tutor.id` association, throwing `UnknownPathException` at runtime. `LessonRepository` already used this convention; `TestRepository` didn't, which is why this call path was broken until fixed.

---

### Calendar Notes

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/calendar-notes` | List all notes |
| GET | `/calendar-notes/{id}` | Note details by ID |
| GET | `/calendar-notes/tutor/{tutorId}` | Notes by tutor |
| GET | `/calendar-notes/range?start={start}&end={end}` | Notes in period |
| POST | `/calendar-notes` | Create new note |
| PUT | `/calendar-notes/{id}` | Update note |
| DELETE | `/calendar-notes/{id}` | Delete note |

**Example Request Body (POST) - with DTO:**
```json
{
  "description": "Staff meeting",
  "startTime": "2026-02-16T10:00:00",
  "endTime": "2026-02-16T11:00:00",
  "creatorId": 3,
  "tutorIds": [3, 5, 7]
}
```

---

### Admins

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/admins` | List all admins |
| GET | `/admins/{id}` | Admin details by ID |
| GET | `/admins/username/{username}` | Admin by username |
| POST | `/admins` | Create new admin |
| PUT | `/admins/{id}` | Update admin |
| DELETE | `/admins/{id}` | **Erase** (anonymize) an admin - see below, not a hard delete |

**`DELETE /{id}` anonymizes, it doesn't delete** (same contract as `Users`/`Students` above - see [Erasure (GDPR-style "delete") instead of hard delete](#erasure-gdpr-style-delete-instead-of-hard-delete)). Scrubs every identifying field: `mail` → `"erased-admin-<id>@erased.invalid"` (still satisfies the `mail_format` `CHECK` constraint), `username` → `"erased-admin-<id>"`, `password` → a random unusable string. Only `createdUsers` (the admin's audit trail of accounts they created) survives untouched.

---

### Push Subscriptions

Backs the Web Push notification feature (standard Push API + VAPID, not Firebase) - one row per browser/device a user has subscribed on. Used to notify a `GUEST` when a lesson is booked for their linked student, and to notify a tutor when a prenotation or calendar note is assigned to them. See [03_Nodejs_Frontend.md - Web Push Notifications](03_Nodejs_Frontend.md#web-push-notifications) for the Node.js side (VAPID config, the `pushService.js` sender, and where the two notification triggers fire from).

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/push-subscriptions/user/{userId}` | All subscriptions (devices) for a user |
| POST | `/push-subscriptions` | Create or update a subscription (upsert by `endpoint`) |
| DELETE | `/push-subscriptions/by-endpoint?endpoint={endpoint}` | Delete a subscription by endpoint |

**Example Request Body (POST) - with DTO:**
```json
{
  "endpoint": "https://fcm.googleapis.com/fcm/send/...",
  "p256dh": "BNcRd...",
  "auth": "tBHI...",
  "userAgent": "Mozilla/5.0 ...",
  "userId": 5
}
```

`endpoint`/`p256dh`/`auth` come straight from the browser's `PushSubscription.toJSON()`; `userAgent` is optional, kept only for debugging which device a subscription belongs to. `POST` upserts by `endpoint` (unique in the DB) - re-subscribing the same browser (e.g. after the push service rotates its keys) updates the existing row instead of creating a duplicate. See [06_Database_Migrations.md - Automatic: `push_subscription` table added](06_Database_Migrations.md#automatic-push_subscription-table-added).

---

### Availability

A tutor's recurring weekly availability slots. See [03_Nodejs_Frontend.md - Availability Page](03_Nodejs_Frontend.md#availability-page) for the UI and [07_Database_Configuration.md - Availability](07_Database_Configuration.md#10-availability) for the table schema.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/availability` | List every tutor's recurring weekly availability slots |
| GET | `/availability/{id}` | Slot details by ID |
| GET | `/availability/tutor/{tutorId}` | Slots belonging to one tutor |
| POST | `/availability` | Create a new recurring slot |
| PUT | `/availability/{id}` | Update a slot's day/time range |
| DELETE | `/availability/{id}` | Delete a single slot |
| DELETE | `/availability` | **Delete every slot, for every tutor** - see below |

**Example Request Body (POST/PUT) - with DTO:**
```json
{
  "weekDay": 1,
  "startTime": "09:00:00",
  "endTime": "12:00:00",
  "tutorId": 4
}
```
`weekDay` is ISO-8601 (1=Monday...7=Sunday). `PUT` ignores `tutorId` - a slot's tutor is never reassigned through this endpoint, only its day/time range.

Role restriction (creating, editing, or deleting a slot is STAFF-only) is enforced in the Node.js frontend layer, not here - same as every other entity in this codebase. The bulk `DELETE /availability` (no `{id}`) wipes the entire table and returns `{ "deletedCount": N }` - backs the "Danger Zone" action on the Availability page; the Node layer re-validates a typed confirmation phrase before ever calling it, since there's no undoing it.

---

### ExceptionDay

A one-off deviation from a tutor's regular `Availability` for a specific date, subject to STAFF approval. See [03_Nodejs_Frontend.md - Availability Page](03_Nodejs_Frontend.md#availability-page) for the submit/review/notification flow and [07_Database_Configuration.md - ExceptionDay](07_Database_Configuration.md#11-exceptionday) for the table schema.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/exception-days` | List every exception, for every tutor, regardless of status |
| GET | `/exception-days/{id}` | Exception details by ID |
| GET | `/exception-days/tutor/{tutorId}` | Exceptions requested by one tutor |
| GET | `/exception-days/tutor/{tutorId}/range?start={start}&end={end}` | One tutor's exceptions in a date range (inclusive) |
| POST | `/exception-days` | Submit a new exception request (always saved `pending`) |
| PUT | `/exception-days/{id}/approve` | Approve a pending exception |
| PUT | `/exception-days/{id}/refuse` | Refuse a pending exception |
| DELETE | `/exception-days/{id}` | Delete an exception outright, regardless of status or type |

**Example Request Body (POST) - with DTO:**
```json
{
  "day": "2026-12-24",
  "type": "absent",
  "startTime": null,
  "endTime": null,
  "tutorId": 4
}
```
`type` is `'present'` or `'absent'`. A `'present'` exception requires `startTime`/`endTime` (and must fall entirely outside the tutor's regular availability on that weekday); the tutor must normally be available that weekday either way - there's nothing to be absent *from*, or to add an exceptional presence relative to, otherwise.

**Partial absence (since 3.2.0):** an `'absent'` exception's `startTime`/`endTime` are optional, not forbidden - `startTime` as an early-departure time (absent from then until end of day), `endTime` as a late-arrival time (absent until then), both (a mid-day gap), or neither (a plain full-day absence). When given, a time must fall *strictly inside* one of the tutor's regular availability slots that day (whichever one, if there's more than one) - an early-departure time at or before a slot's end, or before it even starts, isn't actually "early"; a late-arrival time at or before a slot's start, or after it's already over, isn't actually "late". Validated in `ExceptionDayService.createExceptionDay`, enforced at the database level by the (now relaxed) `times_match_type` constraint - see [06_Database_Migrations.md - Manual SQL: relax `exception_day.times_match_type` for partial absences](06_Database_Migrations.md#manual-sql-relax-exception_daytimes_match_type-for-partial-absences).

**Example Request Body (PUT .../approve or .../refuse) - with DTO:**
```json
{
  "staffId": 1
}
```
Records which STAFF member reviewed it.

Role restriction is enforced in the Node.js frontend layer, not here: submitting a request for yourself is GENERIC/STAFF; approving, refusing, or deleting one - for any tutor - is STAFF only. Approving sends a push notification to the requester with the outcome; submitting a new request notifies every active STAFF member except the submitter.

---

### Ticket

A support ticket raised by a tutor (GENERIC or STAFF) and handled by an admin, with a strictly sequential `open` → `managing` → `closed` lifecycle. See [03_Nodejs_Frontend.md - Ticketing Page](03_Nodejs_Frontend.md#ticketing-page) for the UI and [07_Database_Configuration.md - Ticket](07_Database_Configuration.md#14-ticket) for the table schema.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/tickets` | List every ticket, regardless of status |
| GET | `/api/tickets/{id}` | Ticket details by ID |
| GET | `/api/tickets/user/{userId}` | Tickets raised by one user |
| POST | `/api/tickets` | Submit a new ticket (always saved `open`, no admin assigned) |
| PUT | `/api/tickets/{id}/manage` | Pick up an `open` ticket, moving it to `managing` |
| PUT | `/api/tickets/{id}/close` | Close a `managing` ticket, optionally with a resolution comment |

**Example Request Body (POST) - with DTO:**
```json
{
  "content": "I can't see my Tuesday lesson on the calendar.",
  "userId": 4
}
```
`content` must be non-blank (`400` otherwise). `creation` is set server-side to now; `status` always starts at `open` regardless of what's sent.

**Example Request Body (PUT .../manage) - with DTO:**
```json
{
  "adminId": 1
}
```
Rejected with `400` if the ticket isn't currently `open` - a ticket already being managed, or already closed, can't be picked up again.

**Example Request Body (PUT .../close) - with DTO:**
```json
{
  "adminId": 1,
  "comment": "Fixed - the lesson was assigned to the wrong tutor."
}
```
`comment` is optional (nullable). Rejected with `400` if the ticket isn't currently `managing` - an `open` ticket must be picked up first, and an already-`closed` one can't be closed again. On success, `closure` is set to now.

Role restriction is enforced in the Node.js frontend layer, not here: submitting a ticket for yourself is GENERIC/STAFF, never an admin (who has no tutor session to attribute it to); picking one up or closing it is admin only, and `adminId`/`userId` are always forced from the caller's own session, never taken from the request body as sent by the client.

---

### DashboardNote

A time-bound, Markdown notice an admin publishes to the shared board, fanned out at publication time to every `STAFF`/`GENERIC` user (never `GUEST`) via the `see_dashboard_note` join table. See [03_Nodejs_Frontend.md - Dashboard Notes](03_Nodejs_Frontend.md#dashboard-notes) for the two UIs built on this (admin publishing page and the per-user widget), and [07_Database_Configuration.md - DashboardNote](07_Database_Configuration.md#12-dashboardnote) for the table schema.

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/dashboard-notes` | List every notice, active and expired alike |
| GET | `/api/dashboard-notes/{id}` | Notice details by ID |
| GET | `/api/dashboard-notes/user/{userId}` | Notices distributed to one user (`see_dashboard_note`) |
| POST | `/api/dashboard-notes` | Publish a new notice, fanned out to every `STAFF`/`GENERIC` user |
| DELETE | `/api/dashboard-notes/{noteId}/user/{userId}` | Mark a notice as viewed by one user - removes their `see_dashboard_note` row |
| DELETE | `/api/dashboard-notes/{noteId}/recipients` | Clear every `see_dashboard_note` row for a notice |

**Example Request Body (POST) - with DTO:**
```json
{
  "content": "## This week\n\nReview chapter 3 before Friday's test.",
  "expiration": "2026-12-01T23:59:59",
  "adminId": 1
}
```
`content` must be non-blank and `expiration` must be today or in the future (`400` otherwise); `creation` is always set server-side to now. On success, the note is distributed to every current `STAFF`/`GENERIC` user (`UserRepository.findByRoleIn`) - accounts created afterward are never retroactively added, and `GUEST` accounts are never recipients.

`DELETE .../user/{userId}` and `DELETE .../recipients` are both idempotent: a 404 only if the note itself doesn't exist, otherwise 204 regardless of whether there was actually a row to remove.

Role restriction is enforced in the Node.js frontend layer, not here: publishing is admin only; viewing the board (filtered to just a user's own notices) and marking one as viewed is any authenticated `STAFF`/`GENERIC` session - `GUEST` is blocked, since they're never a recipient. `DELETE .../recipients` isn't reachable from a Node.js route at all - it's called only by the daily midnight cleanup job (see [03_Nodejs_Frontend.md - Dashboard Note Expiration Cleanup](03_Nodejs_Frontend.md#dashboard-note-expiration-cleanup)), which clears a note's recipients once it's expired, whether or not anyone ever viewed it.

---

## Error Handling

### HTTP Status Codes

| Code | Meaning | When It Occurs |
|------|---------|----------------|
| 200 OK | Success | Successful GET, PUT |
| 201 Created | Resource created | Successful POST |
| 204 No Content | Success without body | Successful DELETE |
| 400 Bad Request | Invalid data | Validation failed |
| 401 Unauthorized | Missing/invalid API Key | Incorrect X-API-Key header |
| 404 Not Found | Resource not found | Non-existent ID |
| 500 Internal Server Error | Server error | Unhandled exception |

### Example Error Response

```json
{
  "timestamp": "2026-02-16T10:30:00",
  "status": 404,
  "error": "Not Found",
  "message": "Student with id 999 not found",
  "path": "/api/students/999"
}
```

---

## API Testing

### With cURL

```bash
# GET all students
curl -k -X GET https://localhost:8443/api/students \
     -H "X-API-Key: MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu"

# POST new student
curl -k -X POST https://localhost:8443/api/students \
     -H "X-API-Key: MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu" \
     -H "Content-Type: application/json" \
     -d '{
       "name": "Marco",
       "surname": "Rossi",
       "studentClass": "3A",
       "status": "ACTIVE"
     }'

# GET student by ID
curl -k -X GET https://localhost:8443/api/students/1 \
     -H "X-API-Key: MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu"
```

### With Bash Script

```bash
#!/bin/bash
chmod +x test-api.sh
./test-api.sh
```

Contents of `test-api.sh`:

```bash
#!/bin/bash

API_KEY="MLkOj0KWeVxppf7sJifwRS3gwukG0Mhu"
BASE_URL="https://localhost:8443/api"

echo "Testing Students endpoint..."
curl -k -X GET "$BASE_URL/students" \
     -H "X-API-Key: $API_KEY"

echo "\n\nTesting Users endpoint..."
curl -k -X GET "$BASE_URL/users" \
     -H "X-API-Key: $API_KEY"
```

---

## Troubleshooting

> **📖 For common issues**, see [00_Project_Overview.md - Troubleshooting](00_Project_Overview.md#troubleshooting)

### Backend-Specific Issues

#### Problem: 401 Unauthorized

**Symptoms:**
```
HTTP 401 Unauthorized
```

**Solution:**
- Verify `X-API-Key` header in the request
- Check that the key is in `api.security.keys` in `application.properties`
- Test with curl: `curl -k https://localhost:8443/api/users -H "X-API-Key: your-key"`

---

#### Problem: Circular Reference in JSON

**Symptoms:**
```
JsonMappingException: Infinite recursion (StackOverflowError)
```

**Solution:**
- Use `@JsonIgnoreProperties` on collections:
  ```java
  @JsonIgnoreProperties({"lessons"})
  public class Student { ... }
  ```
  **Do not add `allowGetters = true`** - despite how it reads, it only skips
  the field on *deserialization*; the field is still serialized to every
  caller, defeating the exclusion entirely. This exact mistake shipped on
  `Student` and `Pack` and leaked every student's full lesson/prenotation/
  test/pack history (grades included) to any authenticated caller - see
  CHANGELOG.md's `fix(security)` entry on the Student/Pack entities.
- Or use DTOs to expose only necessary data

---

## Project File Structure

```
backend-api/
├── src/
│   ├── main/
│   │   ├── java/com/tutorly/app/backend_api/
│   │   │   ├── BackendApiApplication.java        # Main entry point
│   │   │   ├── config/
│   │   │   │   ├── ApiKeyInterceptor.java        # API Key validation
│   │   │   │   ├── WebConfig.java                # Spring MVC config
│   │   │   │   └── HttpsRedirectConfig.java      # SSL config
│   │   │   ├── controller/
│   │   │   │   ├── StudentController.java
│   │   │   │   ├── UserController.java
│   │   │   │   ├── LessonController.java
│   │   │   │   ├── PackController.java
│   │   │   │   ├── PrenotationController.java
│   │   │   │   ├── AdminController.java
│   │   │   │   ├── TestController.java
│   │   │   │   └── CalendarNoteController.java
│   │   │   ├── service/
│   │   │   │   ├── StudentService.java
│   │   │   │   ├── UserService.java
│   │   │   │   ├── LessonService.java
│   │   │   │   ├── PackService.java
│   │   │   │   ├── PrenotationService.java
│   │   │   │   ├── AdminService.java
│   │   │   │   ├── TestService.java
│   │   │   │   └── CalendarNoteService.java
│   │   │   ├── repository/
│   │   │   │   ├── StudentRepository.java
│   │   │   │   ├── UserRepository.java
│   │   │   │   ├── LessonRepository.java
│   │   │   │   ├── PrenotationRepository.java
│   │   │   │   ├── AdminRepository.java
│   │   │   │   ├── TestRepository.java
│   │   │   │   ├── CalendarNoteRepository.java
│   │   │   │   ├── PackRepository.java
│   │   │   │   └── AdminCreatesUserRepository.java
│   │   │   ├── entity/
│   │   │   │   ├── Student.java
│   │   │   │   ├── User.java
│   │   │   │   ├── Lesson.java
│   │   │   │   ├── Prenotation.java
│   │   │   │   ├── Admin.java
│   │   │   │   ├── Test.java
│   │   │   │   ├── CalendarNote.java
│   │   │   │   ├── Pack.java
│   │   │   │   ├── AdminCreatesUser.java
│   │   │   │   └── AdminCreatesUserId.java
│   │   │   ├── dto/
│   │   │   │   ├── LessonCreateDTO.java
│   │   │   │   ├── PackCreateDTO.java
│   │   │   │   ├── PrenotationCreateDTO.java
│   │   │   │   ├── PrenotationResponseDTO.java
│   │   │   │   └── CalendarNoteCreateDTO.java
│   │   │   └── gui/
│   │   │       └── ServerLauncherGUI.java        # Swing GUI for server
│   │   └── resources/
│   │       ├── application.properties             # Main config file
│   │       ├── keystore.p12                       # SSL certificate
│   │       ├── static/                            # Static web resources
│   │       └── templates/                         # Templates (if any)
│   └── test/
│       └── java/com/tutorly/app/backend_api/
│           └── BackendApiApplicationTests.java
├── target/                                        # Compiled classes
├── pom.xml                                        # Maven dependencies
├── mvnw                                          # Maven wrapper (Unix)
├── mvnw.cmd                                      # Maven wrapper (Windows)
├── run-gui.sh                                    # Launch script (Unix)
├── run-gui.bat                                   # Launch script (Windows)
├── test-api.sh                                   # API testing script
├── launcher-config.properties                    # GUI config
└── HELP.md                                       # Spring Boot help
```

---

## Interaction Diagrams

### Sequence Diagram: Lesson Creation

```
Client          Controller        Service           Repository      Database
  |                 |                |                    |              |
  |---POST /api/lessons------------->|                    |              |
  |  (LessonCreateDTO)               |                    |              |
  |                 |                |                    |              |
  |                 |---saveLesson()-|                    |              |
  |                 |                |                    |              |
  |                 |                |---findById(tutorId)|              |
  |                 |                |                    |------------->|
  |                 |                |<-------------------|  SELECT      |
  |                 |                |   Optional<User>   |<-------------|
  |                 |                |                    |              |
  |                 |                |---findById(studentId)             |
  |                 |                |                    |------------->|
  |                 |                |<-------------------|  SELECT      |
  |                 |                | Optional<Student>  |<-------------|
  |                 |                |                    |              |
  |                 |                |---save(lesson)---->|              |
  |                 |                |                    |------------->|
  |                 |                |<-------------------|  INSERT      |
  |                 |                |   Lesson entity    |<-------------|
  |                 |                |                    |              |
  |                 |<---Lesson------|                    |              |
  |                 |                |                    |              |
  |<--ResponseEntity(201, Lesson)----|                    |              |
  |                 |                |                    |              |
```

---

## Performance and Optimization

### 1. **Lazy Loading vs Eager Loading**

Spring Data JPA uses **Lazy Loading** by default on `@OneToMany` and `@ManyToMany`:

```java
@OneToMany(mappedBy = "student", fetch = FetchType.LAZY)
private Set<Lesson> lessons;
```

**Pros:**
- Doesn't load unnecessary data
- Reduces initial payload

**Cons:**
- Can cause N+1 query problem
- Requires open session to access lazy data

**Solution: Fetch Join with JPQL**
```java
@Query("SELECT s FROM Student s LEFT JOIN FETCH s.lessons WHERE s.id = :id")
Optional<Student> findByIdWithLessons(@Param("id") Long id);
```

### 2. **Pagination**

For long lists, use `Pageable`:

```java
@GetMapping
public ResponseEntity<Page<Student>> getAllStudents(
        @RequestParam(defaultValue = "0") int page,
        @RequestParam(defaultValue = "20") int size) {
    
    Pageable pageable = PageRequest.of(page, size);
    Page<Student> students = studentService.getAllStudents(pageable);
    return ResponseEntity.ok(students);
}
```

In the repository:
```java
Page<Student> findAll(Pageable pageable);
```

### 3. **Caching**

Enable Spring Cache for frequent queries:

```java
@Service
public class StudentService {
    
    @Cacheable("students")
    public List<Student> getAllStudents() {
        return studentRepository.findAll();
    }
    
    @CacheEvict(value = "students", allEntries = true)
    public Student saveStudent(Student student) {
        return studentRepository.save(student);
    }
}
```

Configuration in `@SpringBootApplication`:
```java
@EnableCaching
public class BackendApiApplication { ... }
```

---

## Continuous Integration / Deployment

### Build with Maven

```bash
# Clean + Compile + Test
mvn clean verify

# Package JAR
mvn clean package

# Skip tests
mvn clean package -DskipTests
```

### JAR Execution

```bash
java -jar target/backend-api-0.0.1-SNAPSHOT.jar
```

---

## Changelog

### Unreleased (2026-08-05)
- ✅ `Pack` REST API added (`PackController`/`PackService`) - previously entity + repository only
- ✅ `Pack` gained `createdAt`/`startTime` timestamp columns
- ✅ New lessons auto-assigned to (and, if only partially fitting, split across) the student's active pack
- ✅ Creating a pack retroactively absorbs the student's prior unassigned lessons
- ✅ `GET /api/packs/student/{studentId}` reports `usedHours`, and for full-but-open packs, `unassignedHours`/`firstUnassignedLessonStart`
- ✅ `PUT /api/packs/{id}/close` closes a pack; `lesson.id_pack` FK changed to `ON DELETE SET NULL` so deleting a pack no longer deletes its lessons

### Unreleased (2026-08-06)
- ✅ `POST /api/users` now accepts `mail` on creation (previously PUT-only)
- ✅ `PATCH /api/users/{id}/profile` added - updates username/email/password, each only if provided (password never nulled out by omission, unlike the raw `PUT /{id}`)
- ✅ `GET /api/students/unassigned`, `GET /api/students/guest/{userId}`, and `PATCH /api/students/{id}/guest` added to manage the `Student.id_user` (GUEST) link
- ✅ `GUEST` role view-restriction is now actually enforced (previously data-model-only) - implemented entirely in the Node.js frontend, see [03_Nodejs_Frontend.md - GUEST Role Access Control](03_Nodejs_Frontend.md#guest-role-access-control)

### v1.0.0 (2026-02-16)
- ✅ Initial implementation with all entities
- ✅ Complete REST API with API Key authentication
- ✅ GUI for server management
- ✅ HTTPS/SSL support
- ✅ PostgreSQL integration

---

**Navigation**  
⬅️ **Previous**: [00_Project_Overview.md](00_Project_Overview.md) | **Next**: [02_Java_GUI_Launcher.md](02_Java_GUI_Launcher.md) ➡️  
🏠 **Home**: [Documentation Index](README.md)

---

**Last updated:** August 6, 2026
