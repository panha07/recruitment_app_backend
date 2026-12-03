"""Entry point for running the Flask recruitment management API."""

from recrument_management_app import create_app

app = create_app()

if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000)
