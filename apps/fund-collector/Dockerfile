FROM python:3.12-slim

WORKDIR /app
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1

COPY requirements.txt .
RUN python -m pip install --no-cache-dir -r requirements.txt
COPY app.py .

USER 10001
EXPOSE 8000
CMD ["waitress-serve", "--listen=0.0.0.0:8000", "--threads=2", "app:app"]
