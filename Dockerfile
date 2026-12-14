# edu-live class server with the instructor dashboard (docker compose up --build). Build context: the repository.
FROM node:22-alpine AS dashboard
WORKDIR /src/dashboard
COPY dashboard/package.json dashboard/package-lock.json ./
RUN npm ci --ignore-scripts
COPY dashboard/ ./
RUN npm run build

FROM eclipse-temurin:21-jdk AS server
WORKDIR /src/server
COPY server/ ./
COPY --from=dashboard /src/server/src/main/resources/static/dashboard ./src/main/resources/static/dashboard
RUN chmod +x gradlew && ./gradlew bootJar --no-daemon -x test

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=server /src/server/build/libs/*.jar app.jar
ENV EDU_DATA_DIR=/data SERVER_PORT=8080
EXPOSE 8080
ENTRYPOINT ["java", "-jar", "/app/app.jar"]
