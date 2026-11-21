# ==============================================================================
# Build Stage: Compile and Package Spring Boot Application
# ==============================================================================
FROM maven:3.9.9-eclipse-temurin-21-alpine AS builder

WORKDIR /build

# Copy Maven descriptor and pre-cache dependencies
COPY pom.xml .
RUN mvn dependency:go-offline -B

# Copy application source code and compile production JAR
COPY src ./src
RUN mvn clean package -DskipTests -B && \
    cp target/changeguard-backend-*.jar app.jar

# ==============================================================================
# Runtime Stage: Minimal Secure Production Container
# ==============================================================================
FROM eclipse-temurin:21-jre-alpine

# Install Git CLI and SSL CA certificates
RUN apk add --no-cache git ca-certificates tzdata

# Create non-root application user and group (UID/GID 10001)
RUN addgroup -S -g 10001 changeguard && \
    adduser -S -u 10001 -G changeguard -h /home/changeguard -s /bin/sh changeguard

WORKDIR /app

# Copy executable jar from builder stage
COPY --from=builder --chown=changeguard:changeguard /build/app.jar /app/app.jar

# Create repository workspace and temporary directories with non-root ownership
RUN mkdir -p /app/repositories /app/tmp && \
    chown -R changeguard:changeguard /app

# Switch to non-root user
USER changeguard:changeguard

# Render injects PORT dynamically; default to 8080
ENV PORT=8080 \
    SPRING_PROFILES_ACTIVE=prod \
    JAVA_TOOL_OPTIONS="-XX:+UseContainerSupport -XX:MaxRAMPercentage=75.0 -XX:InitialRAMPercentage=50.0 -Djava.security.egd=file:/dev/./urandom -Dfile.encoding=UTF-8"

EXPOSE 8080

# Health check probe against Actuator health endpoint
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD wget -qO- http://localhost:${PORT:-8080}/actuator/health || exit 1

ENTRYPOINT ["sh", "-c", "exec java $JAVA_TOOL_OPTIONS -jar /app/app.jar"]
