.PHONY: dev caprover

dev:
	docker compose up --build

caprover:
	mkdir -p dist
	git archive --format=tar --output=dist/bdlearn-caprover.tar HEAD
