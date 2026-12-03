@AGENTS.md

# Course workspace

Course auth and data belong to this app. Authorize every private read and mutation against current course membership. Keep the initial instructors in the Course environment. Additional instructor access belongs to the private course_instructors table. Public staff contact information grants no access. Local login, review services and verification instructions are in README.md. Apply schema changes explicitly to the intended Course database, outside builds.
