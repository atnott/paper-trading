.PHONY: build up down certs test clean run

certs:
	mkdir -p src/app/certs
	@if [ ! -f src/app/certs/jwt-private.pem ]; then \
		openssl genrsa -out src/app/certs/jwt-private.pem 2048 && \
		openssl rsa -in src/app/certs/jwt-private.pem -pubout -out src/app/certs/jwt-public.pem; \
	else \
		echo "Ключи уже существуют в src/app/certs/"; \
	fi

build:
	docker compose build

up:
	docker compose up -d

down:
	docker compose down

test:
	docker compose --profile test up -d --wait test-db redis
	cd src && uv run pytest

clean:
	docker compose down -v

logs:
	docker compose logs -f api

run: certs build up test
