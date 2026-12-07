require "test_helper"

class ProductIdentificationJobTest < ActiveJob::TestCase
  setup do
    @user = User.create!(email: "identification.job.#{SecureRandom.uuid}@example.com", password: "123456")
    @provider = Provider.find_or_initialize_by(id: 1)
    @provider.update!(name: "Amazon", url: "https://www.amazon.es/")
  end

  test "should persist product variants and clear the submitted URL" do
    identification = ProductIdentification.create!(
      user: @user,
      provider: @provider,
      url: "https://www.amazon.es/dp/ABC123"
    )
    original_identify = ProductIdentificationService.method(:identify)
    ProductIdentificationService.singleton_class.define_method(:identify) do |provider_id:, product_url:|
      raise "unexpected provider" unless provider_id == 1
      raise "unexpected URL" unless product_url == "https://www.amazon.es/dp/ABC123"
      [ { "variante" => "80ML", "sku" => "1699307" } ]
    end

    begin
      ProductIdentificationJob.perform_now(identification.id)
    ensure
      ProductIdentificationService.singleton_class.define_method(:identify, original_identify)
    end

    assert identification.reload.completed?
    assert_equal [ { "variante" => "80ML", "sku" => "1699307" } ], identification.identifiers
    assert_nil identification.url
    assert_not_nil identification.finished_at
  end

  test "should persist scraper errors without retaining the URL" do
    identification = ProductIdentification.create!(
      user: @user,
      provider: @provider,
      url: "https://www.amazon.es/dp/ABC123"
    )
    original_identify = ProductIdentificationService.method(:identify)
    ProductIdentificationService.singleton_class.define_method(:identify) do |**_arguments|
      raise ProductIdentificationService::IdentificationError, "identifier_not_found"
    end

    begin
      ProductIdentificationJob.perform_now(identification.id)
    ensure
      ProductIdentificationService.singleton_class.define_method(:identify, original_identify)
    end

    assert identification.reload.failed?
    assert_equal "identifier_not_found", identification.identification_error
    assert_nil identification.url
  end

  test "should fail stale identification requests and clear their URLs" do
    identification = ProductIdentification.create!(
      user: @user,
      provider: @provider,
      url: "https://www.amazon.es/dp/ABC123",
      status: :processing,
      updated_at: 11.minutes.ago
    )

    CleanupStaleProductVerificationBatchesJob.perform_now

    assert identification.reload.failed?
    assert_equal "identification_timeout", identification.identification_error
    assert_nil identification.url
  end

  test "should fail stale pending identification requests before the frontend polling deadline" do
    identification = ProductIdentification.create!(
      user: @user,
      provider: @provider,
      url: "https://www.amazon.es/dp/ABC123",
      status: :pending,
      updated_at: 3.minutes.ago
    )

    CleanupStaleProductVerificationBatchesJob.perform_now

    assert identification.reload.failed?
    assert_equal "identification_timeout", identification.identification_error
    assert_nil identification.url
  end
end
