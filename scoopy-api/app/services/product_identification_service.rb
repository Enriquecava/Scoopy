require "net/http"

class ProductIdentificationService
  SUPPORTED_PROVIDER_IDS = [ 1, 2, 3, 4, 5 ].freeze
  PROCESS_TIMEOUT_SECONDS = 30

  class IdentificationError < StandardError
    attr_reader :code

    def initialize(code)
      @code = code
      super(code)
    end
  end

  class << self
    def identify(provider_id:, product_url:)
      uri = URI.parse(ENV.fetch("SCRAPER_IDENTIFIER_URL", "http://localhost:4000/identify"))
      raise IdentificationError, "identification_unavailable" unless uri.is_a?(URI::HTTP) && uri.host.present?

      http = Net::HTTP.new(uri.host, uri.port)
      http.use_ssl = uri.is_a?(URI::HTTPS)
      http.open_timeout = 5
      http.read_timeout = PROCESS_TIMEOUT_SECONDS

      request = Net::HTTP::Post.new(uri.request_uri, "Content-Type" => "application/json")
      internal_token = ENV["SCRAPER_INTERNAL_TOKEN"].to_s
      raise IdentificationError, "identification_unavailable" if internal_token.blank?

      request["Authorization"] = "Bearer #{internal_token}"
      request.body = { provider_id: provider_id, product_url: product_url }.to_json

      response = http.request(request)
      payload = parse_payload(response.body)

      unless response.is_a?(Net::HTTPSuccess)
        code = if payload.is_a?(Hash)
          case payload["error"]
          when "identifier_not_found"
            "identifier_not_found"
          when "identifier_timeout"
            "identification_timeout"
          else
            "identification_failed"
          end
        else
          "identification_failed"
        end
        raise IdentificationError, code
      end

      identifiers = payload.is_a?(Hash) ? normalize_identifiers(payload["identifiers"]) : nil
      unless identifiers
        raise IdentificationError, "invalid_scraper_response"
      end

      identifiers
    rescue Net::OpenTimeout, Net::ReadTimeout
      raise IdentificationError, "identification_timeout"
    rescue URI::InvalidURIError
      raise IdentificationError, "identification_unavailable"
    end
  end

  def self.parse_payload(body)
    JSON.parse(body)
  rescue JSON::ParserError, TypeError
    nil
  end

  def self.normalize_identifiers(value)
    return unless value.is_a?(Array) && value.any?

    valid = value.all? do |variant|
      variant.is_a?(Hash) &&
        variant["sku"].is_a?(String) &&
        variant["sku"].strip.length.between?(1, 200) &&
        (variant["variante"].nil? || variant["variante"].is_a?(String))
    end
    return unless valid

    value.map do |variant|
      {
        "variante" => variant["variante"]&.strip.presence,
        "sku" => variant["sku"].strip
      }
    end
  end

  private_class_method :parse_payload
  private_class_method :normalize_identifiers
end
