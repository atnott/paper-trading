.PHONY: build up down certs test clean run lint format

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
	docker compose --profile test down --remove-orphans

destroy:
	docker compose --profile test down -v

test:
	docker compose --profile test up -d --wait test-db redis
	cd src && uv run pytest

clean:
	docker compose down -v

logs:
	docker compose logs -f api

lint:
	cd src && uv run ruff check .

format:
	cd src && uv run ruff check --fix . && uv run ruff format .

run: certs build up lint test
